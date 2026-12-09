import { expect, it, vi } from 'vitest';
import { expireCheckoutInvoices } from '../../stripe-service/src/services/checkout-expiry';
import type { Env } from '../../stripe-service/src/types';
const mocks = vi.hoisted(() => ({list:vi.fn(), ack:vi.fn(), retrieve:vi.fn(), void:vi.fn(), settle:vi.fn()}));
vi.mock('@b2b/types',async importOriginal => ({...await importOriginal<typeof import('@b2b/types')>(),overdueCheckouts:mocks.list,callCheckoutOrigin:mocks.ack}));
vi.mock('../../stripe-service/src/services/checkout-settlement',()=>({
  checkoutStripeClient:async()=>({invoices:{retrieve:mocks.retrieve,voidInvoice:mocks.void}}),
  settleCheckoutInvoice:mocks.settle,
}));
const env = {ENVIRONMENT:'development',STRIPE_SECRET_KEY:'sk_test_fixture'} as Env;
const row = {checkout_id:'key',customer:'cus_fixture',invoice:'in_fixture'};
const invoice = {id:row.invoice,customer:row.customer,livemode:false,metadata:{erp_checkout_id:'key'},status:'open'};
it('keeps payable invoices reserved until the due date and confirmed void',async()=>{
  mocks.list.mockResolvedValue([row]); mocks.ack.mockResolvedValue(true);
  mocks.retrieve.mockResolvedValueOnce({...invoice,due_date:Date.now()/1000+86400});
  await expireCheckoutInvoices(env);
  expect(mocks.void).not.toHaveBeenCalled(); expect(mocks.settle).not.toHaveBeenCalled();
  mocks.retrieve.mockResolvedValue({...invoice,due_date:1});
  mocks.void.mockRejectedValueOnce(new Error('Payment could have won'));
  await expect(expireCheckoutInvoices(env)).rejects.toThrow();
  expect(mocks.settle).not.toHaveBeenCalled();
  mocks.retrieve.mockResolvedValueOnce({...invoice,status:'paid'});
  await expireCheckoutInvoices(env);
  expect(mocks.settle).toHaveBeenLastCalledWith(env,row,expect.objectContaining({status:'paid'}));
  mocks.void.mockResolvedValueOnce({...invoice,status:'void'});
  await expireCheckoutInvoices(env);
  expect(mocks.settle).toHaveBeenLastCalledWith(env,row,expect.objectContaining({status:'void'}));
});
