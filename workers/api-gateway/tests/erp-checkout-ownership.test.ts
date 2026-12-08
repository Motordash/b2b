import {afterEach, expect, it, vi} from 'vitest';
import {createInvoiceWithItems} from '../../stripe-service/src/services/invoice.service';
import type {Env} from '../../stripe-service/src/types';

const stripe = vi.hoisted(() => ({customer:vi.fn(), account:vi.fn(), draft:vi.fn()}));
vi.mock('../../stripe-service/src/utils/stripe.utils', () => ({
  validateRequired: () => undefined,
  getStripeClient: () => ({accounts:{retrieve:stripe.account}, customers:{retrieve:stripe.customer}, invoices:{create:stripe.draft}}),
}));
const checkout = 'feedbeef-0123-4000-8000-012345678901';
const env = {ENVIRONMENT:'development', ERP_CHECKOUT_ORIGIN:'http://127.0.0.1:8000',
  ERP_CHECKOUT_TOKEN:'fixture', ERP_CHECKOUT_STRIPE_ACCOUNT:'acct_fixture', STRIPE_SECRET_KEY:'sk_test_fixture'} as Env;
const input = {checkout_id:checkout, portal_order:true, customer_id:'cus_native', user_id:'buyer',
  items:[{stripe_price_id:'erp_fixture', unit_cents:800, quantity:2, metadata:{product_id:'product'}}]};

afterEach(() => {vi.resetAllMocks(); vi.unstubAllGlobals()});

it.each([
  ['unowned ERP reservation', false, 'buyer', false],
  ['Stripe belongs to another account', true, 'other', false],
  ['matched native contact and customer', true, 'buyer', true],
])('validates %s before a Stripe write', async (_, authorized, stripeOwner, expectedDraft) => {
  stripe.account.mockResolvedValue({id:'acct_fixture'});
  stripe.customer.mockResolvedValue({id:'cus_native',livemode:false, metadata:{userId:stripeOwner}});
  stripe.draft.mockRejectedValue(new Error('End of local test'));
  const api = vi.fn(async () => authorized
    ? Response.json({checkout_id:checkout, buyer:'buyer', customer:'cus_native', native_contact:true})
    : new Response(null,{status:403}));
  vi.stubGlobal('fetch', api);
  await expect(createInvoiceWithItems(env,input)).rejects.toThrow();
  expect(api).toHaveBeenCalledWith(env.ERP_CHECKOUT_ORIGIN + '/checkout/bind?view=authorize-draft',
    expect.objectContaining({body:JSON.stringify({checkout_id:checkout,buyer:'buyer',customer:'cus_native'})}));
  expect(stripe.customer).toHaveBeenCalledTimes(authorized ? 1 : 0);
  expect(stripe.draft).toHaveBeenCalledTimes(expectedDraft ? 1 : 0);
});
