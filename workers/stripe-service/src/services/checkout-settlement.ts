import type Stripe from 'stripe';
import { createDb } from '@b2b/db';
import { getOrderByStripeInvoiceId, updateOrder } from '@b2b/db/operations';
import { callCheckoutOrigin } from '@b2b/types';
import type { Env } from '../types';
import { getStripeClient } from '../utils/stripe.utils';

export interface CheckoutInvoiceRef {
  checkout_id: string;
  customer: string;
  invoice: string;
}

export async function checkoutStripeClient(env: Env) {
  if (env.ENVIRONMENT !== 'development' || !env.ERP_CHECKOUT_STRIPE_ACCOUNT ||
      !/^(?:rk|sk)_test_/.test(env.STRIPE_SECRET_KEY)) {
    throw new Error('ERP checkout requires a configured Stripe sandbox');
  }
  const stripe = getStripeClient(env);
  if ((await stripe.accounts.retrieve()).id !== env.ERP_CHECKOUT_STRIPE_ACCOUNT) {
    throw new Error('ERP checkout Stripe sandbox account mismatch');
  }
  return stripe;
}

export function checkoutInvoiceReference(invoice: Stripe.Invoice): CheckoutInvoiceRef {
  const checkout = invoice.metadata?.erp_checkout_id;
  if (invoice.livemode !== false || invoice.metadata?.source !== 'b2b_order' ||
      !checkout || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(checkout) ||
      typeof invoice.customer !== 'string' || !invoice.customer.startsWith('cus_') ||
      !invoice.id?.startsWith('in_')) {
    throw new Error('Unexpected Stripe checkout invoice');
  }
  return {checkout_id: checkout, customer: invoice.customer, invoice: invoice.id};
}

export async function settleCheckoutInvoice(
  env: Env,
  reference: CheckoutInvoiceRef,
  invoice: Stripe.Invoice | null,
) {
  let paidAt: string | undefined;
  if (invoice) {
    const actual = checkoutInvoiceReference(invoice);
    if (actual.checkout_id !== reference.checkout_id || actual.invoice !== reference.invoice ||
        actual.customer !== reference.customer || invoice.currency !== 'eur') {
      throw new Error('Stripe invoice identity mismatch');
    }
    if (invoice.status === 'paid' && invoice.paid_out_of_band === false &&
        invoice.amount_paid > 0 && invoice.amount_remaining === 0 && invoice.status_transitions?.paid_at) {
      paidAt = new Date(invoice.status_transitions.paid_at * 1000).toISOString();
    } else if (invoice.status !== 'void') {
      throw new Error('Stripe invoice has no supported terminal outcome');
    }
  }
  // null is only passed after a signed deletion event or an acknowledged delete API call.
  const action = paidAt ? 'paid' : 'void';
  const settlement = invoice && paidAt
    ? {...reference, amount_paid_cents: invoice.amount_paid, currency: invoice.currency, paid_at: paidAt}
    : {...reference};
  if (!await callCheckoutOrigin(env, action, settlement)) {
    throw new Error('ERP acknowledgement pending');
  }
  const db = createDb(env.DB);
  const order = await getOrderByStripeInvoiceId(db, reference.invoice);
  if (!order) {
    if (!invoice) return; // A deleted draft may never have reached the B2B order list.
    throw new Error('Gateway order pending');
  }
  if (order.id !== reference.checkout_id) throw new Error('Gateway checkout identity mismatch');
  if (paidAt) {
    if (order.stripe_status === 'paid') return;
    await updateOrder(db, order.id, {stripe_status: 'paid', status: 'confirmed', paid_at: paidAt});
  } else if (order.stripe_status !== 'void') {
    await updateOrder(db, order.id, {stripe_status: 'void', status: 'cancelled'});
  }
}
