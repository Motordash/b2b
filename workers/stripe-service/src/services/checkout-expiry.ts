import { callCheckoutOrigin, erpCheckoutMode, overdueCheckouts } from '@b2b/types';
import type { Env } from '../types';
import { checkoutStripeClient, settleCheckoutInvoice } from './checkout-settlement';

export async function expireCheckoutInvoices(env: Env) {
  const stripe = await checkoutStripeClient(env);
  let after = '';
  let failed = false;
  for (;;) {
    const rows = await overdueCheckouts(env, after);
    for (const row of rows) {
      after = row.checkout_id;
      try {
        if (!row.invoice) {
          if (!await callCheckoutOrigin(env, 'expire_unbound', row)) throw new Error();
          continue;
        }
        let invoice = await stripe.invoices.retrieve(row.invoice);
        const reference = {...row, invoice: row.invoice,
          ...(invoice.metadata?.erp_portal_order === '1' ? {portal: true} : {})};
        if (invoice.id !== row.invoice || invoice.livemode !== (erpCheckoutMode(env) === 'live') ||
            (erpCheckoutMode(env) === 'live' && (invoice.metadata?.erp_portal_order !== '1' || invoice.metadata?.source !== 'b2b_order')) ||
            invoice.customer !== row.customer || invoice.metadata?.erp_checkout_id !== row.checkout_id)
          throw new Error('Invoice identity mismatch');
        if (invoice.status === 'draft') {
          // A bound, abandoned draft is never released until Stripe confirms deletion.
          const deleted = await stripe.invoices.del(invoice.id);
          if (!deleted.deleted || deleted.id !== reference.invoice) throw new Error();
          await settleCheckoutInvoice(env, reference, null);
        } else {
          if (invoice.status === 'open' || invoice.status === 'uncollectible') {
            if (!invoice.due_date || invoice.due_date > Date.now() / 1000) continue;
            invoice = await stripe.invoices.voidInvoice(invoice.id);
          }
          await settleCheckoutInvoice(env, reference, invoice);
        }
      } catch {
        failed = true;
        console.error('ERP checkout reconciliation pending', row.checkout_id);
      }
    }
    if (rows.length < 30) break;
  }
  if (failed) throw new Error('ERP checkout reconciliation incomplete');
}
