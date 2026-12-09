import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import webhooks from '../../stripe-service/src/routes/webhooks.routes';
import type { Env } from '../../stripe-service/src/types';

const api = vi.hoisted(() => ({
  account: vi.fn(), invoice: vi.fn(), charge: vi.fn(), intent: vi.fn(), refund: vi.fn(), list: vi.fn(),
}));
vi.mock('../../stripe-service/src/utils/stripe.utils', () => ({
  getStripeClient: () => ({accounts: {retrieve: api.account}, invoices: {retrieve: api.invoice},
    charges: {retrieve: api.charge}, paymentIntents: {retrieve: api.intent},
    refunds: {retrieve: api.refund, list: api.list}}),
}));

const env = {ENVIRONMENT: 'development', ERP_CHECKOUT_ORIGIN: 'http://127.0.0.1:8899',
  ERP_CHECKOUT_TOKEN: 'test-role', ERP_CHECKOUT_STRIPE_ACCOUNT: 'acct_TestAccount',
  STRIPE_SECRET_KEY: 'rk_test_fixture', STRIPE_WEBHOOK_SECRET: 'whsec_fixture'} as Env;
const checkout = 'deddbeef-0123-4000-8000-012345678901';
const paid = 1760000000;
const invoice = {object:'invoice', id:'in_Fixture', customer:'cus_Buyer', charge:'ch_Charge', payment_intent:'pi_Paid',
  status:'paid', livemode:false, currency:'eur', total:2600, amount_paid:2600, amount_remaining:0,
  paid_out_of_band:false, status_transitions:{paid_at:paid},
  metadata:{source:'b2b_order', erp_checkout_id:checkout, erp_portal_order:'1'}};
const charge = {object:'charge', id:invoice.charge, customer:invoice.customer, invoice:invoice.id,
  payment_intent:invoice.payment_intent, livemode:false, paid:true, captured:true, status:'succeeded',
  amount:2600, amount_captured:2600, amount_refunded:2600, currency:'eur'};

function refund(id = 're_One', amount = 2600, status = 'succeeded') {
  return {object:'refund', id, amount, status, charge:charge.id, payment_intent:invoice.payment_intent,
    currency:'eur', created:paid + 60, balance_transaction:{id:'txn_' + id.slice(3), object:'balance_transaction',
      type:'refund', source:id, currency:'eur', amount:-amount, created:paid + 70}};
}
const one = refund();
const writes = vi.fn(async (_url: string, init: RequestInit) => {
  const input = JSON.parse(String(init.body));
  if (!input.refunds) return Response.json({state:'paid'});
  const amount = input.amount_refunded_cents;
  return Response.json({order:'SO-TEST', state:amount === 2600 ? 'refunded' : amount ? 'partially_refunded' : 'unchanged',
    stock:amount === 2600 ? 'closed' : 'unchanged', finance:amount ? 'posted' : 'unchanged'});
});
function payload(call = 0) { return JSON.parse(String(writes.mock.calls[call][1].body)); }
function send(type: string, object: unknown, envelope: Record<string, unknown> = {}, secret = env.STRIPE_WEBHOOK_SECRET, runtime = env) {
  const timestamp = Math.floor(Date.now()/1000);
  const data = JSON.stringify({object:'event',id:'evt_Fixture',type,livemode:false,data:{object},...envelope});
  const signature = createHmac('sha256', secret).update(timestamp + '.' + data).digest('hex');
  return webhooks.request('/', {method:'POST', headers:{'stripe-signature':'t=' + timestamp + ',v1=' + signature}, body:data}, runtime);
}
beforeEach(() => {
  api.account.mockResolvedValue({id:env.ERP_CHECKOUT_STRIPE_ACCOUNT}); api.invoice.mockResolvedValue(invoice);
  api.charge.mockResolvedValue(charge); api.refund.mockResolvedValue(one);
  api.intent.mockResolvedValue({id:invoice.payment_intent,customer:invoice.customer,livemode:false,latest_charge:charge.id,invoice:null});
  api.list.mockResolvedValue({has_more:false, data:[one]}); vi.stubGlobal('fetch',writes);
});
afterEach(() => {vi.clearAllMocks(); vi.unstubAllGlobals()});

it.each(['refund.created','refund.updated','charge.refund.updated'])('sends the verified full amount and booking from %s', async type => {
  const result = await send(type,{...one,status:'pending',amount:3});
  expect(result.status).toBe(200);
  expect(api.refund).toHaveBeenCalledWith(one.id);
  expect(api.list).toHaveBeenCalledWith({charge:charge.id,limit:100,expand:['data.balance_transaction']});
  expect(writes.mock.calls[0][0]).toBe(env.ERP_CHECKOUT_ORIGIN + '/checkout/paid?view=refund');
  expect(payload()).toEqual({checkout_id:checkout,invoice:invoice.id,customer:invoice.customer,charge:charge.id,currency:'eur',
    paid_at:new Date(paid*1000).toISOString(),amount_paid_cents:2600,amount_refunded_cents:2600,
    refunds:[{id:one.id,amount_cents:2600,created_at:new Date((paid+60)*1000).toISOString(),
      balance_transaction:one.balance_transaction.id, booked_at:new Date((paid+70)*1000).toISOString()}]});
});
it('keeps a postage refund partial, then combines two successful refunds across webhook types and replays', async () => {
  const postage = refund('re_Postage',400), goods = refund('re_Goods',2200);
  api.charge.mockResolvedValueOnce({...charge,amount_refunded:400}); api.refund.mockResolvedValue(postage);
  api.list.mockResolvedValueOnce({has_more:false,data:[postage]});
  expect((await send('refund.updated',postage)).status).toBe(200);
  expect(payload().amount_refunded_cents).toBe(400);
  api.list.mockResolvedValue({has_more:false,data:[goods,postage]});
  expect((await send('charge.refunded',charge)).status).toBe(200);
  expect((await send('charge.refunded',charge)).status).toBe(200);
  expect(payload(1).amount_refunded_cents).toBe(2600);
  expect(payload(1).refunds.map((r: any) => r.id)).toEqual([goods.id,postage.id]);
  expect(payload(2)).toEqual(payload(1));
});
it('replays a delayed invoice.paid through refund settlement after a successful refund', async () => {
  expect((await send('refund.created',one)).status).toBe(200);
  expect((await send('invoice.paid',invoice)).status).toBe(200);
  expect(writes.mock.calls[1][0]).toBe(writes.mock.calls[0][0]); expect(payload(0)).toEqual(payload(1));
});
it('can read the original charge through the invoice payment intent', async () => {
  api.invoice.mockResolvedValue({...invoice,charge:null});
  api.intent.mockResolvedValue({id:invoice.payment_intent,customer:invoice.customer,livemode:false,latest_charge:charge.id});
  expect((await send('refund.updated',one)).status).toBe(200); expect(writes).toHaveBeenCalledOnce();
});
it('recovers the exact invoice link from the payment intent when Stripe omits it on the charge', async () => {
  api.charge.mockResolvedValue({...charge,invoice:null});
  const intent = {id:invoice.payment_intent,customer:invoice.customer,livemode:false,invoice:invoice.id};
  api.intent.mockResolvedValueOnce({...intent,latest_charge:'ch_Unrelated'});
  expect((await send('refund.updated',one)).status).toBe(503); expect(writes).not.toHaveBeenCalled();
  api.intent.mockResolvedValue({...intent,latest_charge:charge.id});
  expect((await send('refund.updated',one)).status).toBe(200); expect(payload().invoice).toBe(invoice.id);
});
it('settles an ordinary paid invoice and then its refund with the same original payment date', async () => {
  api.charge.mockResolvedValueOnce({...charge,amount_refunded:0});
  expect((await send('invoice.paid',invoice)).status).toBe(200); expect(writes.mock.calls[0][0]).toMatch(/\/paid$/);
  expect((await send('refund.updated',one)).status).toBe(200); expect(payload(1).paid_at).toBe(payload().paid_at);
});
it.each(['pending','requires_action'])('does not send an undecided %s refund to ERP', async status => {
  api.list.mockResolvedValue({has_more:false,data:[refund('re_One',2600,status)]});
  expect((await send('refund.created',one)).status).toBe(200); expect(writes).not.toHaveBeenCalled();
});
it('sends a current failure for review without adding failed or pending amounts', async () => {
  const failed = refund('re_One',2600,'failed');
  api.charge.mockResolvedValue({...charge,amount_refunded:0});
  api.list.mockResolvedValue({has_more:false,data:[failed]});
  expect((await send('refund.failed',one)).status).toBe(200);
  expect(payload()).toMatchObject({amount_refunded_cents:0,refunds:[],review_failed_refunds:[one.id]});
});
it('accepts a failed refund after an earlier full refund while ERP keeps the shipping stop and flags finance', async () => {
  expect((await send('refund.updated',one)).status).toBe(200);
  api.charge.mockResolvedValue({...charge,amount_refunded:0});
  api.list.mockResolvedValue({has_more:false,data:[refund('re_One',2600,'failed')]});
  writes.mockResolvedValueOnce(Response.json({order:'SO-TEST',state:'unchanged',stock:'closed',finance:'review'}));
  expect((await send('refund.failed',one)).status).toBe(200);
  expect(payload(1)).toMatchObject({amount_refunded_cents:0,refunds:[],review_failed_refunds:[one.id]});
});
it('a credit note alone or a refund on an unrelated charge never counts as cash returned on a checkout', async () => {
  api.charge.mockResolvedValue({...charge,amount_refunded:0}); api.list.mockResolvedValue({has_more:false,data:[]});
  expect((await send('credit_note.created',{object:'credit_note',id:'cn_Credit',invoice:invoice.id,livemode:false,amount:2600})).status).toBe(200);
  api.charge.mockResolvedValue({...charge,invoice:null}); expect((await send('refund.updated',one)).status).toBe(200);
  api.charge.mockResolvedValue(charge); api.invoice.mockResolvedValue({...invoice,metadata:{}});
  expect((await send('charge.refunded',charge)).status).toBe(200); expect(writes).not.toHaveBeenCalled();
});
it.each(['wrong bank source','wrong booking amount','no ledger access'])('keeps the refund evidence available for manual accounting: %s', async kind => {
  const transaction = {...one.balance_transaction};
  if (kind === 'wrong bank source') transaction.source='re_Different';
  if (kind === 'wrong booking amount') transaction.amount=-2;
  if (kind === 'no ledger access') {
    api.list.mockRejectedValueOnce(Object.assign(new Error('restricted'),{type:'StripePermissionError'}));
    api.list.mockResolvedValue({has_more:false,data:[{...one,balance_transaction:'txn_Restricted'}]});
  } else api.list.mockResolvedValue({has_more:false,data:[{...one,balance_transaction:transaction}]});
  expect((await send('refund.updated',one)).status).toBe(200);
  expect(payload().refunds[0]).not.toHaveProperty('balance_transaction');
  expect(payload().refunds[0]).not.toHaveProperty('booked_at');
  if (kind === 'no ledger access') expect(api.list).toHaveBeenLastCalledWith({charge:charge.id,limit:100});
});
it.each([
  ['wrong charge',{id:'ch_Other'}],['wrong customer',{customer:'cus_Other'}],['wrong payment',{payment_intent:'pi_Other'}],
  ['wrong currency',{currency:'usd'}],['wrong billed total',{amount_captured:2500}],['wrong mode',{livemode:true}],
])('retries when the source charge cannot confirm the binding: %s', async (_label, change) => {
  api.charge.mockResolvedValue({...charge,...change as object});
  expect((await send('refund.updated',one)).status).toBe(503); expect(writes).not.toHaveBeenCalled();
});
it.each([
  ['missing triggered refund',{has_more:false,data:[refund('re_Other')]}],
  ['truncated',{has_more:true,data:[one]}], ['duplicate id',{has_more:false,data:[one,one]}],
  ['different source payment',{has_more:false,data:[{...one,charge:'ch_Other'}]}],
  ['future unknown status',{has_more:false,data:[{...one,status:'unconfirmed'}]}],
])('retries when cumulative refund evidence is ambiguous: %s', async (_label, page) => {
  api.list.mockResolvedValue(page);
  expect((await send('refund.updated',one)).status).toBe(503); expect(writes).not.toHaveBeenCalled();
});
it('retries a paid invoice while the charge refund amount is still missing from the list', async () => {
  api.list.mockResolvedValue({has_more:false,data:[]});
  expect((await send('invoice.paid',invoice)).status).toBe(503); expect(writes).not.toHaveBeenCalled();
});
it('requires a valid signature and the configured mode and account', async () => {
  expect((await send('refund.created',one,{},'incorrect')).status).toBe(400);
  expect((await send('refund.created',one,{livemode:true})).status).toBe(400);
  expect((await send('refund.created',one,{account:'acct_Other'})).status).toBe(400);
  expect(api.account).not.toHaveBeenCalled();
  api.account.mockResolvedValue({id:'acct_Different'}); expect((await send('refund.created',one)).status).toBe(503);
  expect(writes).not.toHaveBeenCalled();
});
it('requires a native portal invoice and sends the refund with the Stripe worker Access identity on the production profile', async () => {
  const account='acct_LiveFixture', origin='https://b2b-erp.motordash.be';
  const live={...env,ENVIRONMENT:'production' as const,ERP_CHECKOUT_LIVE_ENABLED:'true',ERP_CHECKOUT_ORIGIN:origin,
    ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT:account,ERP_CHECKOUT_TOKEN:undefined,STRIPE_SECRET_KEY:'rk_live_offline',
    ERPNEXT_ACCESS_CLIENT_ID:'offline-stripe-role',ERPNEXT_ACCESS_CLIENT_SECRET:'offline-access'};
  api.account.mockResolvedValue({id:account}); api.charge.mockResolvedValue({...charge,livemode:true});
  api.invoice.mockResolvedValueOnce({...invoice,livemode:true,metadata:{...invoice.metadata,erp_portal_order:'0'}})
    .mockResolvedValue({...invoice,livemode:true});
  const run = () => send('refund.updated',one,{account,livemode:true},env.STRIPE_WEBHOOK_SECRET,live);
  expect((await run()).status).toBe(503); expect(writes).not.toHaveBeenCalled();
  expect((await run()).status).toBe(200);
  expect(writes.mock.calls[0][0]).toBe(origin+'/checkout/paid?view=refund');
  expect(writes.mock.calls[0][1].headers).toMatchObject({'CF-Access-Client-Id':'offline-stripe-role','CF-Access-Client-Secret':'offline-access'});
});
it('acknowledges Stripe only after ERP confirms the requested refund, including a retry after a lost response', async () => {
  writes.mockResolvedValueOnce(new Response(null,{status:503}));
  writes.mockResolvedValueOnce(Response.json({order:'SO-TEST',state:'paid',stock:'unchanged',finance:'unchanged'}));
  expect((await send('refund.updated',one)).status).toBe(503);
  expect((await send('refund.updated',one)).status).toBe(503);
  expect((await send('refund.updated',one)).status).toBe(200);
  expect(payload(2)).toEqual(payload());
});
