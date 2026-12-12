import type Stripe from 'stripe';
import { createDb } from '@b2b/db';
import { getOrderByStripeInvoiceId, updateOrder } from '@b2b/db/operations';
import { callCheckoutOrigin, erpCheckoutMode, erpCustomerMode, updatePortalArchive } from '@b2b/types';
import type { Env } from '../types';
import { getStripeClient } from '../utils/stripe.utils';
import { paidCheckoutTime, refundEventSource, syncInvoiceRefunds } from './checkout-refunds';

export interface CheckoutInvoiceRef {
  checkout_id: string;
  customer: string;
  invoice: string;
  portal?: boolean;
}

export async function customerStripeClient(env: Env) {
  return accountClient(env, erpCustomerMode(env));
}

export async function checkoutStripeClient(env: Env) {
  return accountClient(env, erpCheckoutMode(env));
}

// Only report identity. A caller cannot obtain a client for a disabled checkout.
export async function checkStripeAccount(env: Env) {
  if (env.ENVIRONMENT !== 'production' && env.ENVIRONMENT !== 'development') return false;
  try {
    await accountClient(env, env.ENVIRONMENT === 'production' ? 'live' : 'test');
    return true;
  } catch {
    return false;
  }
}

async function accountClient(env: Env, mode: 'live' | 'test' | undefined) {
  const expected = mode === 'live' ? env.ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT : env.ERP_CHECKOUT_STRIPE_ACCOUNT;
  const keyMode = /^(?:rk|sk)_(test|live)_.+/.exec(env.STRIPE_SECRET_KEY || '')?.[1];
  if (!mode || keyMode !== mode || !expected || (mode === 'live' && !/^acct_[a-zA-Z0-9]+$/.test(expected))) {
    throw new Error('ERP checkout Stripe account or key mode is not configured');
  }
  const stripe = getStripeClient(env);
  if ((await stripe.accounts.retrieve()).id !== expected) throw new Error('ERP checkout Stripe account mismatch');
  return stripe;
}

export async function verifyCheckoutCustomer(stripe: Stripe, customerId: string, buyer: string, live: boolean) {
  if (!customerId || !buyer) throw new Error('Stripe customer and portal account are required');
  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted || customer.id !== customerId || customer.livemode !== live || customer.metadata.userId !== buyer)
    throw new Error('Stripe customer does not belong to this portal account');
}

export function checkoutInvoiceReference(env: Env, invoice: Stripe.Invoice): CheckoutInvoiceRef {
  const checkout = invoice.metadata?.erp_checkout_id;
  const mode = erpCheckoutMode(env);
  if (!mode || invoice.livemode !== (mode === 'live') || (mode === 'live' && invoice.metadata?.erp_portal_order !== '1') || invoice.metadata?.source !== 'b2b_order' ||
      !checkout || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(checkout) ||
      typeof invoice.customer !== 'string' || !invoice.customer.startsWith('cus_') ||
      !invoice.id?.startsWith('in_')) {
    throw new Error('Unexpected Stripe checkout invoice');
  }
  return {checkout_id: checkout, customer: invoice.customer, invoice: invoice.id,
    ...(invoice.metadata?.erp_portal_order === '1' ? {portal: true} : {})};
}

export async function refreshCheckoutRefund(env: Env, event: Stripe.Event) {
  const stripe = await checkoutStripeClient(env);
  const source = await refundEventSource(stripe, event);
  if (!source.invoice) return; // A standalone charge has no checkout invoice.
  const invoice = await stripe.invoices.retrieve(source.invoice);
  if (invoice.id !== source.invoice || invoice.livemode !== event.livemode)
    throw new Error('Stripe refund invoice mismatch');
  if (!invoice.metadata?.erp_checkout_id) return;
  const reference = checkoutInvoiceReference(env, invoice);
  if (invoice.status !== 'paid' && !source.charge) return; // A credit note can also reduce an unpaid invoice.
  await syncInvoiceRefunds(env, stripe, invoice, reference, source);
}

export async function settleCheckoutInvoice(
  env: Env,
  reference: CheckoutInvoiceRef,
  invoice: Stripe.Invoice | null,
  client?: Stripe,
) {
  if (erpCheckoutMode(env) === 'live' && !reference.portal)
    throw new Error('Live ERP settlement requires a native portal order');
  let paidAt: string | undefined;
  if (invoice) {
    const actual = checkoutInvoiceReference(env, invoice);
    if (actual.checkout_id !== reference.checkout_id || actual.invoice !== reference.invoice ||
        actual.customer !== reference.customer || invoice.currency !== 'eur') {
      throw new Error('Stripe invoice identity mismatch');
    }
    if (invoice.status === 'paid') {
      paidAt = paidCheckoutTime(invoice);
      // A late invoice.paid reaches the same ERP transition as a refund that arrived first.
      if ((invoice.charge || invoice.payment_intent) &&
          await syncInvoiceRefunds(env, client ?? await checkoutStripeClient(env), invoice, reference)) return;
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
  // ERP owns new portal checkouts. A signed deletion carries the same ownership marker.
  if (invoice?.metadata?.erp_portal_order === '1' || reference.portal) return;
  const db = createDb(env.DB);
  const order = await getOrderByStripeInvoiceId(db, reference.invoice);
  if (!order) {
    if (!invoice) return; // A deleted draft may never have reached the B2B order list.
    throw new Error('Gateway order pending');
  }
  if (order.id !== reference.checkout_id) throw new Error('Gateway checkout identity mismatch');
  if (paidAt) {
    if (order.stripe_status !== 'paid') await updateOrder(db, order.id, {stripe_status: 'paid', status: 'confirmed', paid_at: paidAt});
  } else if (order.stripe_status !== 'void') {
    await updateOrder(db, order.id, {stripe_status: 'void', status: 'cancelled'});
  }
  await syncHistoricalInvoice(env, reference.invoice);
}

export async function syncHistoricalInvoice(env: Env, invoice: string) {
  if (env.ERP_PORTAL_ARCHIVE_SYNC_ENABLED !== 'true') return;
  const order = await getOrderByStripeInvoiceId(createDb(env.DB), invoice);
  if (!order) return;
  await updatePortalArchive(env, {checkout_id: order.id, buyer: order.user_id, invoice,
    stripe_status: order.stripe_status, order_status: order.status, paid_at: order.paid_at,
    invoice_url: order.invoice_url, invoice_pdf: order.invoice_pdf, invoice_number: order.invoice_number,
    due_date: order.due_date});
}
