import { afterEach, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import checkout from '../src/routes/invoices.routes';
import webhooks from '../../stripe-service/src/routes/webhooks.routes';

const stubs = vi.hoisted(() => ({ invoice: vi.fn(), order: vi.fn(), update: vi.fn() }));
vi.mock('../src/middleware/auth', () => ({
  requireStripeCustomerMiddleware: async (c: any, next: any) => {
    c.set('user', {userId:'buyer', stripeCustomerId:'cus_test'}); await next();
  },
}));
vi.mock('../src/utils/stripe', () => ({createInvoice: stubs.invoice}));
vi.mock('@b2b/db', () => ({createDb: () => ({})}));
vi.mock('@b2b/db/operations', () => ({
  getOrderWithItems: async () => null, getOrderByStripeInvoiceId: async () => ({id:'order'}), updateOrder: stubs.update,
  createOrder: stubs.order, createOrderItems: vi.fn(),
}));
vi.mock('../src/services/notifications.service', () => ({notifyInvoiceCreated: vi.fn()}));

const key = 'feedbeef-0123-4000-8000-012345678901';
const env = { ENVIRONMENT:'development', ERP_CHECKOUT_ENABLED:'true', ERP_CHECKOUT_ORIGIN:'http://127.0.0.1:8000',
  ERP_CHECKOUT_TOKEN:'synthetic', STRIPE_SECRET_KEY:'sk_test_synthetic', STRIPE_WEBHOOK_SECRET:'whsec_fixture' } as any;
const cart = {checkout_id:key,items:[{stripe_price_id:'price_1',quantity:1,metadata:{product_id:'product'}}]};
const buy = () => checkout.request('/', {method:'POST',body:JSON.stringify(cart)},env);
afterEach(() => {vi.clearAllMocks(); vi.unstubAllGlobals()});

it('stops checkout before Stripe when the stock move loses', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null,{status:409})));
  expect((await buy()).status).toBe(409);
  expect(stubs.invoice).not.toHaveBeenCalled();
  expect(stubs.order).not.toHaveBeenCalled();
});
it('waits for the matching ERP reservation before starting Stripe', async () => {
  const calls:string[] = [];
  vi.stubGlobal('fetch',vi.fn(async () => {calls.push('hold'); return Response.json({checkout_id:key})}));
  stubs.invoice.mockImplementation(async () => {calls.push('invoice'); return {invoice_id:'in_test',amount_due:100,status:'open'}});
  expect((await buy()).status).toBe(200);
  expect(calls).toEqual(['hold','invoice']);
});
function webhook(type:string,status:string,valid=true) {
  const timestamp = Math.floor(Date.now()/1000);
  const event = JSON.stringify({id:'evt_fixture',type,livemode:false,created:timestamp,data:{object:{
    id:'in_test',object:'invoice',customer:'cus_test',status,metadata:{erp_checkout_id:key,source:'b2b_order'},
    amount_remaining:0,status_transitions:{paid_at:timestamp},
  }}});
  const digest = createHmac('sha256',valid ? env.STRIPE_WEBHOOK_SECRET : 'wrong').update(timestamp+'.'+event).digest('hex');
  return webhooks.request('/',{method:'POST',headers:{'stripe-signature':'t='+timestamp+',v1='+digest},body:event},env);
}
it.each([['invoice.paid','paid','paid'],['invoice.voided','void','void']])(
  'forwards signed %s and asks Stripe to retry an unavailable ERP', async (type,status,action) => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null,{status:503}))
      .mockResolvedValueOnce(Response.json({state:action}));
    vi.stubGlobal('fetch',fetch);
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
