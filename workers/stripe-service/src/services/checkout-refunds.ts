import type Stripe from 'stripe';
import { syncCheckoutRefund } from '@b2b/types';
import type { Env } from '../types';
import type { CheckoutInvoiceRef } from './checkout-settlement';

export const checkoutRefundEvents = new Set<Stripe.Event.Type>([
  'charge.refunded', 'refund.created', 'refund.updated', 'refund.failed', 'charge.refund.updated',
  'credit_note.created', 'credit_note.updated', 'credit_note.voided',
]);

function stripeId(value: string | {id: string} | null) {
  return typeof value === 'string' ? value : value?.id;
}

export function paidCheckoutTime(invoice: Stripe.Invoice) {
  if (invoice.status !== 'paid' || invoice.paid_out_of_band !== false || invoice.currency !== 'eur' ||
      !Number.isSafeInteger(invoice.amount_paid) || invoice.amount_paid <= 0 ||
      invoice.amount_remaining !== 0 || !invoice.status_transitions?.paid_at) {
    throw new Error('Stripe invoice has no confirmed checkout payment');
  }
  return new Date(invoice.status_transitions.paid_at * 1000).toISOString();
}

async function invoiceForCharge(stripe: Stripe, charge: Stripe.Charge) {
  const invoice = stripeId(charge.invoice);
  const intentId = stripeId(charge.payment_intent);
  if (invoice || !intentId) return invoice;
  const intent = await stripe.paymentIntents.retrieve(intentId);
  if (intent.id !== intentId || intent.livemode !== charge.livemode || stripeId(intent.customer) !== stripeId(charge.customer) ||
      (intent.invoice && stripeId(intent.latest_charge) !== charge.id)) throw new Error('Stripe payment intent charge mismatch');
  return stripeId(intent.invoice);
}

async function listChargeRefunds(stripe: Stripe, charge: string) {
  const params = {charge, limit: 100};
  try {
    return await stripe.refunds.list({...params, expand: ['data.balance_transaction']});
  } catch (error) {
    // A restricted key can confirm a refund even when it cannot read the ledger booking.
    if (!(error instanceof Error && 'type' in error && error.type === 'StripePermissionError')) throw error;
    return await stripe.refunds.list(params);
  }
}

/** Events locate records. The refund amounts and statuses always come from the original charge. */
export async function refundEventSource(stripe: Stripe, event: Stripe.Event) {
  const object = event.data.object;
  if (object.object === 'credit_note') {
    if (object.livemode !== event.livemode) throw new Error('Credit note mode mismatch');
    return {invoice: stripeId(object.invoice)};
  }
  let chargeId: string | undefined;
  let refundId: string | undefined;
  if (object.object === 'charge' && event.type === 'charge.refunded') {
    if (object.livemode !== event.livemode) throw new Error('Charge mode mismatch');
    chargeId = object.id;
  } else if (object.object === 'refund') {
    const refund = await stripe.refunds.retrieve(object.id);
    if (refund.id !== object.id) throw new Error('Stripe refund identity mismatch');
    chargeId = stripeId(refund.charge);
    refundId = refund.id;
  } else {
    throw new Error('Unexpected Stripe refund event');
  }
  if (!chargeId) return {};
  const charge = await stripe.charges.retrieve(chargeId);
  if (charge.id !== chargeId || charge.livemode !== event.livemode) throw new Error('Stripe charge identity mismatch');
  return {invoice: await invoiceForCharge(stripe, charge), charge, refundId};
}

export async function syncInvoiceRefunds(
  env: Env, stripe: Stripe, invoice: Stripe.Invoice, reference: CheckoutInvoiceRef,
  refresh?: {charge?: Stripe.Charge; refundId?: string; invoice?: string},
) {
  let chargeId = stripeId(invoice.charge);
  const intentId = stripeId(invoice.payment_intent);
  if (!chargeId && intentId) {
    const intent = await stripe.paymentIntents.retrieve(intentId);
    if (intent.id !== intentId || intent.livemode !== invoice.livemode ||
        stripeId(intent.customer) !== reference.customer) throw new Error('Stripe payment intent mismatch');
    chargeId = stripeId(intent.latest_charge);
  }
  if (!chargeId) {
    if (refresh?.charge) throw new Error('Refund has no matching invoice payment');
    return false;
  }
  const charge = refresh?.charge ?? await stripe.charges.retrieve(chargeId);
  const originalInvoice = refresh?.charge ? refresh.invoice : await invoiceForCharge(stripe, charge);
  if (charge.id !== chargeId || charge.livemode !== invoice.livemode || originalInvoice !== reference.invoice ||
      stripeId(charge.customer) !== reference.customer || stripeId(charge.payment_intent) !== intentId) {
    throw new Error('Refund charge does not belong to this checkout invoice');
  }
  if (!Number.isSafeInteger(charge.amount_refunded) || charge.amount_refunded < 0 || charge.amount_refunded > charge.amount_captured)
    throw new Error('Stripe charge has an invalid refund total');
  if (!refresh && charge.amount_refunded === 0) return false;
  const paidAt = paidCheckoutTime(invoice);
  if (!charge.paid || !charge.captured || charge.status !== 'succeeded' || charge.currency !== invoice.currency ||
      charge.amount_captured !== invoice.amount_paid || invoice.total !== invoice.amount_paid) {
    throw new Error('Refund does not match the collected invoice total');
  }
  const page = await listChargeRefunds(stripe, charge.id);
  if (page.has_more !== false || !Array.isArray(page.data) || (charge.amount_refunded > 0 && !page.data.length) ||
      new Set(page.data.map(r => r.id)).size !== page.data.length ||
      (refresh?.refundId && !page.data.some(r => r.id === refresh.refundId))) {
    throw new Error('Stripe refund list is incomplete');
  }
  const refunds = [];
  const failed: string[] = [];
  let amount = 0;
  let reported = 0;
  for (const refund of page.data) {
    if (!/^(?:re|pyr)_[A-Za-z0-9]+$/.test(refund.id) || stripeId(refund.charge) !== charge.id || stripeId(refund.payment_intent) !== intentId ||
        refund.currency !== charge.currency || !Number.isSafeInteger(refund.amount) || refund.amount <= 0 ||
        !Number.isSafeInteger(refund.created) || refund.created <= 0) throw new Error('Stripe refund identity mismatch');
    reported += refund.amount;
    if (refund.status === 'succeeded') {
      const transaction = refund.balance_transaction;
      const booking = transaction && typeof transaction === 'object' && /^txn_[A-Za-z0-9]+$/.test(transaction.id) &&
        stripeId(transaction.source) === refund.id && transaction.amount === -refund.amount &&
        transaction.currency === refund.currency && ['refund', 'payment_refund'].includes(transaction.type) &&
        Number.isSafeInteger(transaction.created) && transaction.created > 0
        ? {balance_transaction: transaction.id, booked_at: new Date(transaction.created * 1000).toISOString()} : {};
      refunds.push({id: refund.id, amount_cents: refund.amount, created_at: new Date(refund.created * 1000).toISOString(), ...booking});
      amount += refund.amount;
    } else if (refund.status === 'failed' || refund.status === 'canceled') {
      failed.push(refund.id);
    } else if (refund.status !== 'pending' && refund.status !== 'requires_action') {
      throw new Error('Unknown Stripe refund status');
    }
  }
  if (amount > charge.amount_refunded || reported < charge.amount_refunded) throw new Error('Stripe refund totals conflict');
  if (refunds.length || failed.length) {
    await syncCheckoutRefund(env, {
      checkout_id: reference.checkout_id, invoice: reference.invoice, customer: reference.customer, charge: charge.id,
      paid_at: paidAt, amount_paid_cents: invoice.amount_paid, amount_refunded_cents: amount, currency: invoice.currency,
      refunds, ...(failed.length ? {review_failed_refunds: failed} : {}),
    });
  }
  return amount > 0;
}
