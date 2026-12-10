import worker from './index.js';

// Deployment check for the operator only. Never return keys, customer data or webhook URLs.
const expectedUrl = 'https://b2b-stripe-service.benkee-sauter.workers.dev/webhooks';
const events = ['invoice.paid','invoice.voided','invoice.deleted','invoice.payment_failed',
  'charge.refunded','refund.created','refund.updated','refund.failed','charge.refund.updated',
  'credit_note.created','credit_note.updated','credit_note.voided'];

async function status(env) {
  const key = (env.STRIPE_SECRET_KEY || '').trim();
  const result = { liveKey: /^(sk|rk)_live_/.test(key), signingKey: /^whsec_/.test(env.STRIPE_WEBHOOK_SECRET || '') };
  if (!result.liveKey) return result;
  async function read(path) {
    try {
      const r = await fetch('https://api.stripe.com/v1/' + path, {
        headers: {Authorization: 'Bearer ' + key, 'Stripe-Version': '2025-02-24.acacia'}, redirect: 'manual'
      });
      if (!r.ok) return {httpStatus: r.status};
      const data = await r.json();
      return data || {httpStatus: 502};
    } catch (error) { return {httpStatus: error instanceof TypeError ? 599 : 598}; }
  }
  const [a, endpoints] = await Promise.all([read('account'), read('webhook_endpoints?limit=100')]);
  const matches = (Array.isArray(endpoints.data) ? endpoints.data : []).filter(e => e.url === expectedUrl && e.livemode === true);
  return {...result, accountStatus:a.httpStatus || 200, id:a.id, name:a.business_profile?.name,
    currency:a.default_currency, charges:a.charges_enabled, payouts:a.payouts_enabled,
    endpointsStatus:endpoints.httpStatus || 200, incomplete:!!endpoints.has_more,
    matching:matches.map(e=>({enabled:e.status === 'enabled', version:e.api_version,
      missing:events.filter(t=>!e.enabled_events?.includes('*') && !e.enabled_events?.includes(t))}))};
}

export default {
  ...worker,
  async fetch(request,env,ctx) {
    if (new URL(request.url).pathname !== '/internal/4tparts/stripe-status') return worker.fetch(request,env,ctx);
    if (request.method !== 'GET' || !env.RELEASE_CHECK_KEY || request.headers.get('X-Release-Check') !== env.RELEASE_CHECK_KEY)
      return new Response(null,{status:404});
    try {
      const report = await status(env);
      return new Response(JSON.stringify(report), {headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
    } catch { return new Response(null,{status:502}); }
  }
};
