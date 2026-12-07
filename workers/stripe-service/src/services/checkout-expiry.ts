import { callCheckoutOrigin, overdueCheckouts } from '@b2b/types';
import type { Env } from '../types';
import { getStripeClient } from '../utils/stripe.utils';

export async function expireCheckoutInvoices(env: Env) {
  if (env.ENVIRONMENT !== 'development' || !env.STRIPE_SECRET_KEY.startsWith('sk_test_'))
    throw new Error('ERP checkout requires Stripe test mode');
  const stripe = getStripeClient(env);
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
        if (invoice.livemode || invoice.customer !== row.customer || invoice.metadata?.erp_checkout_id !== row.checkout_id)
          throw new Error('Invoice identity mismatch');
        if (invoice.status === 'draft') {
          // A bound, abandoned draft is never released until Stripe confirms deletion.
          const deleted = await stripe.invoices.del(invoice.id);
          if (!deleted.deleted || deleted.id !== row.invoice) throw new Error();
        } else {
          if (invoice.status === 'open' || invoice.status === 'uncollectible') {
            if (!invoice.due_date || invoice.due_date > Date.now() / 1000) continue;
            invoice = await stripe.invoices.voidInvoice(invoice.id);
          }
          if (invoice.status !== 'void' && invoice.status !== 'paid') throw new Error();
        }
        if (!await callCheckoutOrigin(env, invoice.status === 'paid' ? 'paid' : 'void', row))
          throw new Error('ERP acknowledgement pending');
      } catch {
        failed = true;
        console.error('ERP checkout reconciliation pending', row.checkout_id);
      }
    }
    if (rows.length < 30) break;
  }
  if (failed) throw new Error('ERP checkout reconciliation incomplete');
}
