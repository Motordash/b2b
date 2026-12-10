// Temporary release entry point. No setup action can be invoked over HTTP.
import service, {inspectStripe, events} from './production.mjs';

export default {
  fetch: service.fetch,
  async scheduled(event, env) {
    const until = Number(env.WEBHOOK_SETUP_UNTIL);
    if (event.cron !== '* * * * *' || !Number.isSafeInteger(until) ||
        until < Date.now() || until > Date.now() + 20 * 60_000 ||
        env.ENVIRONMENT !== 'production' || env.ERP_CHECKOUT_LIVE_ENABLED !== 'false') return;

    const key = env.STRIPE_SECRET_KEY?.trim();
    const {report, endpoint} = await inspectStripe({...env, STRIPE_SECRET_KEY:key});
    if (!report.pinned || !report.signingKey || !report.charges || !report.payouts ||
        report.name !== '4Tparts' || report.currency !== 'eur' || report.incomplete ||
        !endpoint || !/^we_[A-Za-z0-9]+$/.test(endpoint.id) || endpoint.status !== 'enabled' ||
        endpoint.api_version !== '2025-08-27.basil' || !Array.isArray(endpoint.enabled_events) ||
        !endpoint.enabled_events.includes('invoice.paid') || !endpoint.enabled_events.includes('invoice.voided') ||
        !report.matching[0].missing.length) return;

    // Send only the union of event names. Never alter the destination, signing secret or API version.
    const next = [...new Set([...endpoint.enabled_events, ...events])].sort();
    const body = new URLSearchParams();
    for (const type of next) body.append('enabled_events[]', type);
    const response = await fetch('https://api.stripe.com/v1/webhook_endpoints/' + endpoint.id, {
      method:'POST', redirect:'manual', body,
      headers:{Authorization:'Bearer ' + key, 'Stripe-Version':'2025-02-24.acacia',
        'Idempotency-Key':'4tparts-events-' + endpoint.id + '-' + until},
    });
    if (!response.ok) throw new Error('Stripe subscription update HTTP ' + response.status);
  }
};
