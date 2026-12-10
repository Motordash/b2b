import { afterEach, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import checkout from '../src/routes/invoices.routes';
import webhooks from '../../stripe-service/src/routes/webhooks.routes';

const stubs = vi.hoisted(() => ({
  invoice: vi.fn(), order: vi.fn(), update: vi.fn(), publish: vi.fn(), retrieve: vi.fn(), account: vi.fn(),
  lookupOrder: vi.fn(), sessionUser: vi.fn(),
}));
vi.mock('../src/middleware/auth', () => ({
  requireStripeCustomerMiddleware: async (c: any, next: any) => {
    c.set('user', {userId:'buyer', stripeCustomerId:'cus_test', email: 'buyer@example.invalid',
      role: 'customer', isVerified: true, ...stubs.sessionUser()}); await next();
  },
}));
vi.mock('../src/utils/stripe', () => ({createInvoice: stubs.invoice, publishCheckoutInvoice: stubs.publish}));
vi.mock('../../stripe-service/src/utils/stripe.utils', () => ({getStripeClient: () => ({
  accounts: {retrieve: stubs.account}, invoices: {retrieve: stubs.retrieve},
})}));
vi.mock('@b2b/db', () => ({createDb: () => ({})}));
vi.mock('@b2b/db/operations', () => ({
  getOrderWithItems: async () => null, getOrderById: async () => null, getOrderByStripeInvoiceId: async () => stubs.lookupOrder() ?? {id: key, stripe_status: 'open'}, updateOrder: stubs.update,
  createOrder: vi.fn(), createCheckoutOrder: stubs.order, createOrderItems: vi.fn(),
}));
vi.mock('../src/services/notifications.service', () => ({notifyInvoiceCreated: vi.fn()}));

const key = 'feedbeef-0123-4000-8000-012345678901';
const env = { ENVIRONMENT:'development', ERP_CHECKOUT_ENABLED:'true', ERP_CHECKOUT_ORIGIN:'http://127.0.0.1:8000',
  ERP_CHECKOUT_TOKEN:'synthetic', ERP_CHECKOUT_STRIPE_ACCOUNT: 'acct_fixture', STRIPE_SECRET_KEY:'sk_test_synthetic', STRIPE_WEBHOOK_SECRET:'whsec_fixture' } as any;
const cart = {checkout_id:key,items:[{stripe_price_id:'price_1',quantity:1,metadata:{product_id:'product'}}]};
const buy = () => checkout.request('/', {method:'POST',body:JSON.stringify(cart)},env);
afterEach(() => {vi.resetAllMocks(); vi.unstubAllGlobals()});

it('does not fall back to Shopify checkout when an account is outside the ERP pilot', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const response = await checkout.request('/', {method:'POST', body:JSON.stringify(cart)},
    {...env, ERP_CHECKOUT_PILOT_USER:'another-user'});
  expect(response.status).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
  expect(stubs.invoice).not.toHaveBeenCalled();
});
it.each([
  ['verified native buyer', 'other@example.invalid', true, 'customer', 409],
  ['unverified buyer', 'other@example.invalid', false, 'customer', 403],
  ['unknown buyer', 'third@example.invalid', true, 'customer', 403],
  ['administrator', 'other@example.invalid', true, 'admin', 403],
])('checks the server session for the %s before reserving', async (_, email, isVerified, role, status) => {
  stubs.sessionUser.mockReturnValue({email, isVerified, role});
  const api = vi.fn(async () => new Response(null,{status:409}));
  vi.stubGlobal('fetch', api);
  const response = await checkout.request('/', {method:'POST', body:JSON.stringify({...cart, user_id:'someone-else',customer:'cus_other'})},
    {...env, ERP_PORTAL_ORDERS_ENABLED:'true', ERP_CHECKOUT_PILOT_EMAIL:'buyer@example.invalid', ERP_CUSTOMER_PROFILE_EMAILS:'other@example.invalid'});
  expect(response.status).toBe(status);
  if (status === 409) {
    expect(api.mock.calls).toHaveLength(1);
    expect(JSON.parse((api.mock.calls as any)[0][1].body)).toMatchObject({customer:'cus_test', portal:{buyer:'buyer', email}});
  } else expect(api).not.toHaveBeenCalled();
  expect(stubs.invoice).not.toHaveBeenCalled();
});

it('stops checkout before Stripe when the stock move loses', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null,{status:409})));
  expect((await buy()).status).toBe(409);
  expect(stubs.invoice).not.toHaveBeenCalled();
  expect(stubs.order).not.toHaveBeenCalled();
});
it('lets the buyer start a fresh attempt after a confirmed cancellation', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null,{status:410})));
  const response = await buy();
  expect(response.status).toBe(410);
  expect((await response.json()).code).toBe('invoices/checkout-closed');
  expect(stubs.invoice).not.toHaveBeenCalled();
});
it('rejects ERP redirects without forwarding the credentials', async () => {
  const fetch = vi.fn(async () => new Response(null,{status:302,headers:{Location:'https://elsewhere.invalid'}}));
  vi.stubGlobal('fetch',fetch);
  expect((await buy()).status).toBe(500);
  expect(fetch).toHaveBeenCalledWith(env.ERP_CHECKOUT_ORIGIN+'/checkout/reserve', expect.objectContaining({redirect:'manual'}));
  expect(stubs.invoice).not.toHaveBeenCalled();
});
it('waits for the matching ERP reservation before starting Stripe', async () => {
  const calls:string[] = [];
  vi.stubGlobal('fetch',vi.fn(async () => {calls.push('hold'); return Response.json({checkout_id:key})}));
  stubs.invoice.mockImplementation(async () => {calls.push('draft'); return {
    invoice_id:'in_test',amount_due:100,status:'draft',
    product_line_items: [{id:'il_1',metadata:{product_id:'product',stripe_price_id:'price_1'},quantity:1}],
  }});
  stubs.order.mockImplementation(async () => {calls.push('order')});
  stubs.publish.mockImplementation(async () => {calls.push('publish'); return {invoice_id:'in_test',status:'open'}});
  expect((await buy()).status).toBe(200);
  expect(calls).toEqual(['hold','draft','order','publish']);
  stubs.order.mockRejectedValue(new Error('D1 unavailable'));
  expect((await buy()).status).toBe(500);
  expect(stubs.publish).toHaveBeenCalledTimes(1);
});
const timestamp = Math.floor(Date.now()/1000);
function stripeInvoice(status: string) {
  return {id:'in_test', object:'invoice', customer:'cus_test', livemode:false, status,
    metadata:{erp_checkout_id:key,source:'b2b_order'}, currency:'eur', amount_paid:100, paid_out_of_band:false,
    amount_remaining:0,status_transitions:{paid_at:timestamp}};
}
function webhook(type:string,status:string,valid=true,snapshot = stripeInvoice(status), runtime = env) {
  const event = JSON.stringify({id:'evt_fixture',type,livemode:false,created:timestamp,data:{object:snapshot}});
  const digest = createHmac('sha256',valid ? env.STRIPE_WEBHOOK_SECRET : 'wrong').update(timestamp+'.'+event).digest('hex');
  return webhooks.request('/',{method:'POST',headers:{'stripe-signature':'t='+timestamp+',v1='+digest},body:event},runtime);
}
it.each([['invoice.paid','paid','paid'],['invoice.voided','void','void']])(
  'forwards signed %s and asks Stripe to retry an unavailable ERP', async (type,status,action) => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null,{status:503}))
      .mockResolvedValueOnce(Response.json({state:action}));
    vi.stubGlobal('fetch',fetch);
    stubs.account.mockResolvedValue({id:'acct_fixture'});
    stubs.retrieve.mockResolvedValue(stripeInvoice(status));
    expect((await webhook(type,status)).status).toBe(503);
    expect(stubs.update).not.toHaveBeenCalled();
    expect((await webhook(type,status)).status).toBe(200);
    expect(fetch.mock.calls[1][0]).toBe(env.ERP_CHECKOUT_ORIGIN+'/checkout/'+action);
    expect(stubs.update).toHaveBeenCalledTimes(1);
  });
it('retains the hold on payment failure and rejects invalid signatures',async () => {
  const fetch=vi.fn(); vi.stubGlobal('fetch',fetch);
  expect((await webhook('invoice.payment_failed','open')).status).toBe(200);
  expect((await webhook('invoice.paid','paid',false)).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it('requires current Stripe settlement, keeps the hold on a manual payment and checks the sandbox',async () => {
  const fetch=vi.fn(); vi.stubGlobal('fetch',fetch);
  stubs.account.mockResolvedValueOnce({id:'acct_other'}).mockResolvedValue({id:'acct_fixture'});
  expect((await webhook('invoice.paid','paid')).status).toBe(503);
  expect(stubs.retrieve).not.toHaveBeenCalled();
  stubs.retrieve.mockResolvedValueOnce(stripeInvoice('open'))
    .mockResolvedValueOnce({...stripeInvoice('paid'), paid_out_of_band:true});
  expect((await webhook('invoice.paid','paid')).status).toBe(503);
  expect((await webhook('invoice.paid','paid')).status).toBe(503);
  expect(fetch).not.toHaveBeenCalled();
});
it('releases a deleted draft according to its signed event', async () => {
  const fetch=vi.fn().mockResolvedValue(Response.json({state:'void'}));
  vi.stubGlobal('fetch',fetch);
  stubs.account.mockResolvedValue({id:'acct_fixture'});
  expect((await webhook('invoice.deleted','draft')).status).toBe(200);
  expect(stubs.retrieve).not.toHaveBeenCalled();
  expect(fetch.mock.calls[0][0]).toBe(env.ERP_CHECKOUT_ORIGIN+'/checkout/void');
});

const nativeRunner = process.env.B2B_ERPNEXT_PROOF_PYTHON;
const nativeCwd = process.env.B2B_ERPNEXT_PROOF_SITES;
function nativeProof(action: string, key?: string, input?: unknown) {
  const args = ['-m', 'integration.b2b_checkout.stripe_webhook_proof', action];
  if (key) args.push(key);
  return JSON.parse(execFileSync(nativeRunner!, args, {
    cwd: nativeCwd, input: input ? JSON.stringify(input) : undefined, encoding: 'utf8', timeout: 15_000,
  }));
}

it.runIf(Boolean(nativeRunner && nativeCwd)).each([
  ['invoice.paid','paid'], ['invoice.voided','void'], ['invoice.deleted','draft'],
])('processes signed %s twice against native ERPNext', async (event, status) => {
  const fixture = nativeProof('prepare');
  const runtime = {...env, ERP_CHECKOUT_TOKEN: 'native-fixture-only'};
  stubs.account.mockResolvedValue({id:'acct_fixture'});
  const invoice = {...stripeInvoice(status), id: fixture.invoice, customer: fixture.customer, amount_paid: fixture.amount,
    metadata: {source:'b2b_order',erp_checkout_id:fixture.checkout_id}};
  stubs.retrieve.mockResolvedValue(invoice);
  stubs.lookupOrder.mockReturnValue({id:fixture.checkout_id,stripe_status:'open'});
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const authorization = (init.headers as Record<string,string>).Authorization;
    const result = nativeProof('request', undefined, {path,authorization,body:JSON.parse(init.body as string)});
    return result.body ? Response.json(result.body, {status:result.status}) : new Response(null, {status:result.status});
  }));
  try {
    expect((await webhook(event,status,true,invoice,runtime)).status).toBe(200);
    expect((await webhook(event,status,true,invoice,runtime)).status).toBe(200);
    const paid = event === 'invoice.paid';
    expect(nativeProof('observe',fixture.checkout_id)).toEqual({
      state: paid ? 'paid' : 'void', docstatus: paid ? 1 : null, paid: paid ? [[fixture.amount]] : [],
      sales_invoices: paid ? 1 : 0, payment_entries: paid ? 1 : 0, released: !paid, physical: 10,
    });
  } finally {
    expect(nativeProof('cleanup',fixture.checkout_id)).toEqual({cleaned:true});
  }
}, 30_000);

it.each([750, 1500, 2250])('passes ERP postage of %i cents to Stripe once on invoice retry', async (postage) => {
  const quote = {product: 'product', price: 'erp_native', cents: 165, quantity: 2, name:'ERP artikel'};
  const portal = {...env, ERP_PORTAL_ORDERS_ENABLED: 'true', ERP_CHECKOUT_PILOT_EMAIL: 'buyer@example.invalid'};
  const api = vi.fn()
    .mockResolvedValueOnce(Response.json({checkout_id:key, quote:[quote], shipping_cents:postage}))
    .mockResolvedValueOnce(Response.json({checkout_id:key, invoice:'in_saved'}));
  vi.stubGlobal('fetch', api);
  stubs.invoice.mockResolvedValue({invoice_id:'in_saved'});
  stubs.publish.mockResolvedValue({invoice_id:'in_saved', hosted_invoice_url:'https://invoice.stripe.com/test'});
  const request = () => checkout.request('/', {method:'POST', body:JSON.stringify({...cart, shipping_cost:postage})}, portal);
  expect((await request()).status).toBe(200);
  expect((await request()).status).toBe(200);
  expect(stubs.invoice).toHaveBeenCalledTimes(1);
  expect(stubs.invoice.mock.calls[0][1]).toMatchObject({
    portal_order:true, shipping_cost_cents:postage,
    items:[{stripe_price_id:'erp_native',unit_cents:165,quantity:2,metadata:{product_name:'ERP artikel'}}],
  });
  expect(stubs.order).not.toHaveBeenCalled();
  expect(stubs.publish).toHaveBeenCalledTimes(2);
});

it.each([['invoice.paid','paid'],['invoice.voided','void'],['invoice.deleted','draft']])(
  'settles a retried portal %s without using the legacy order table', async (event, status) => {
    const invoice = stripeInvoice(status);
    Object.assign(invoice.metadata, {erp_portal_order:'1', userId:'buyer'});
    stubs.account.mockResolvedValue({id:'acct_fixture'});
    stubs.retrieve.mockResolvedValue(invoice);
    stubs.lookupOrder.mockImplementation(() => { throw new Error('D1 unavailable'); });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({state:status === 'paid' ? 'paid' : 'void'})));
    expect((await webhook(event,status,true,invoice)).status).toBe(200);
    expect((await webhook(event,status,true,invoice)).status).toBe(200);
    expect(stubs.lookupOrder).not.toHaveBeenCalled();
    expect(stubs.update).not.toHaveBeenCalled();
  });

it('does not create an invoice when ERP rejects an outdated delivery charge', async () => {
  const api = vi.fn().mockResolvedValue(new Response(null, {status:409}));
  vi.stubGlobal('fetch', api);
  const portal = {...env, ERP_PORTAL_ORDERS_ENABLED:'true', ERP_CHECKOUT_PILOT_EMAIL:'buyer@example.invalid'};
  const response = await checkout.request('/', {method:'POST', body:JSON.stringify({...cart, shipping_cost:713})}, portal);
  expect(response.status).toBe(409);
  expect(JSON.parse(api.mock.calls[0]![1].body).portal.expected_shipping_cents).toBe(713);
  expect(stubs.invoice).not.toHaveBeenCalled();
  expect(stubs.publish).not.toHaveBeenCalled();
});

it('quotes the Belgian postcode without forwarding an address or a browser shipping price', async () => {
  const sums = {subtotal_cents:999, shipping_cents:750, tax_cents:367, total_cents:2116, shipping_grams:1000, parcel_count:1};
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({...sums, private_cost:648}))
    .mockResolvedValueOnce(Response.json({shipping:'manual'}, {status:409}));
  vi.stubGlobal('fetch', fetch);
  const quote = (zip_code: string) => checkout.request('/quote', {method:'POST', body: JSON.stringify({
    country:'BE', zip_code, lines:cart.items, street:'private', shipping_cost:1,
  })}, {...env, ERP_PORTAL_ORDERS_ENABLED:'true', COMMERCE_LIMITER:{limit: async () => ({success:true})}});
  expect((await quote('100')).status).toBe(422);
  expect(fetch).not.toHaveBeenCalled();
  const result = await quote('1000');
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual(sums);
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({country:'BE', zip_code:'1000', lines:cart.items,
    buyer:'buyer', email:'buyer@example.invalid', customer:'cus_test'});
  const manual = await quote('1000');
  expect(manual.status).toBe(409);
  expect(await manual.json()).toEqual({code:'shipping/manual'});
  expect(stubs.invoice).not.toHaveBeenCalled();
});
