import { createHmac } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import webhooks from '../../stripe-service/src/routes/webhooks.routes';

const stripe = vi.hoisted(() => ({accounts:{retrieve:vi.fn()},customers:{retrieveTaxId:vi.fn()}}));
vi.mock('../../stripe-service/src/utils/stripe.utils', () => ({getStripeClient: () => stripe}));

const env = {ENVIRONMENT:'development', ERP_CUSTOMER_VAT_ENABLED:'true', ERP_CHECKOUT_ORIGIN:'http://127.0.0.1:8000',
  ERP_CHECKOUT_TOKEN:'fixture', ERP_CHECKOUT_STRIPE_ACCOUNT:'acct_fixture', STRIPE_SECRET_KEY:'sk_test_fixture', STRIPE_WEBHOOK_SECRET:'whsec_fixture'};
const tax = {livemode:false,id:'txi_1', object:'tax_id', type:'eu_vat', value:'BE0123456789', customer:'cus_a'};
function webhook(signingSecret: string) {
  const body = JSON.stringify({id:'evt_fixture',object:'event',livemode:false,type:'customer.tax_id.updated',
    data:{object:{...tax,verification:{status:'pending'}}}});
  const time = Math.floor(Date.now()/1000);
  const mac = createHmac('sha256',signingSecret).update(time + '.' + body).digest('hex');
  return webhooks.request('/',{method:'POST',headers:{'stripe-signature':'t='+time+',v1='+mac},body},env);
}
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('verifies the signature and fetches current Stripe VAT status before writing the scoped ERP company', async () => {
  stripe.accounts.retrieve.mockResolvedValue({id:'acct_fixture'});
  stripe.customers.retrieveTaxId.mockResolvedValue({...tax, verification:{status:'verified',verified_name:'Fixture A'}});
  const origin = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe('http://127.0.0.1:8000/checkout/bind?view=customer-tax');
    expect(JSON.parse(String(init.body))).toMatchObject({stripe_customer_id:'cus_a',state:'verified',tax_record:'txi_1',tax_number:'BE0123456789'});
    return Response.json({handled:true});
  });
  vi.stubGlobal('fetch', origin);
  expect((await webhook('invalid')).status).toBe(400);
  expect(stripe.customers.retrieveTaxId).not.toHaveBeenCalled();
  expect((await webhook(env.STRIPE_WEBHOOK_SECRET)).status).toBe(200);
  expect(stripe.customers.retrieveTaxId).toHaveBeenCalledWith('cus_a','txi_1');
  expect(origin).toHaveBeenCalledOnce();
  origin.mockResolvedValueOnce(new Response(null,{status:503}));
  expect((await webhook(env.STRIPE_WEBHOOK_SECRET)).status).toBe(503);
});
