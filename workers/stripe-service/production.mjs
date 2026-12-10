import worker from './index.js';

export const expectedUrl = 'https://b2b-stripe-service.benkee-sauter.workers.dev/webhooks';
export const events = [
  'invoice.paid', 'invoice.voided', 'invoice.deleted', 'invoice.payment_failed',
  'charge.refunded', 'refund.created', 'refund.updated', 'refund.failed', 'charge.refund.updated',
  'credit_note.created', 'credit_note.updated', 'credit_note.voided',
  'customer.tax_id.created', 'customer.tax_id.updated', 'customer.tax_id.deleted',
];

export async function inspectStripe(env) {
  const key = env.STRIPE_SECRET_KEY || '';
  const liveKey = /^(sk|rk)_live_/.test(key);
  const signingKey = /^whsec_/.test(env.STRIPE_WEBHOOK_SECRET || '');
  if (!liveKey) return {report: {liveKey, signingKey}};

  async function read(path) {
    try {
      const r = await fetch('https://api.stripe.com/v1/' + path, {
        headers: {Authorization: 'Bearer ' + key, 'Stripe-Version': '2025-02-24.acacia'}, redirect: 'manual'
      });
      if (!r.ok) return {httpStatus: r.status};
      return (await r.json()) || {httpStatus: 502};
    } catch { return {httpStatus: 503}; }
  }
  const [a, endpoints] = await Promise.all([read('account'), read('webhook_endpoints?limit=100')]);
  const matches = (Array.isArray(endpoints.data) ? endpoints.data : []).filter(e => e.url === expectedUrl && e.livemode === true);
  const pinned = !!a.id && a.id === env.ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT;
  const report = {
    liveKey, signingKey, pinned, accountStatus: a.httpStatus || 200, id: a.id, name: a.business_profile?.name,
    currency: a.default_currency, charges: a.charges_enabled, payouts: a.payouts_enabled,
    endpointsStatus: endpoints.httpStatus || 200, incomplete: !!endpoints.has_more,
    matching: matches.map(e => ({
      enabled: e.status === 'enabled', version: e.api_version,
      missing: events.filter(t => !e.enabled_events?.includes('*') && !e.enabled_events?.includes(t)),
    })),
  };
  return {report, endpoint: matches.length === 1 ? matches[0] : undefined};
}

export default {
  ...worker,
  async fetch(request, env, ctx) {
    const bindings = {...env, STRIPE_SECRET_KEY: env.STRIPE_SECRET_KEY?.trim(),
      STRIPE_WEBHOOK_SECRET: env.STRIPE_WEBHOOK_SECRET?.trim()};
    if (new URL(request.url).pathname !== '/internal/4tparts/stripe-status') return worker.fetch(request, bindings, ctx);
    if (request.method !== 'GET' || !env.RELEASE_CHECK_KEY || request.headers.get('X-Release-Check') !== env.RELEASE_CHECK_KEY)
      return new Response(null, {status:404});
    try {
      const {report} = await inspectStripe(bindings);
      return Response.json(report, {headers:{'Cache-Control':'no-store'}});
    } catch { return new Response(null, {status:502}); }
  }
};
