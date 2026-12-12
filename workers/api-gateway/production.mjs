import gateway, { connectionReport, preparationReady } from './index.js';

const sessions = new Set(['/auth/login','/auth/validate','/auth/refresh','/auth/logout']);
const held = () => Response.json({code:'checkout/maintenance',message:'Bestellen en wijzigingen opslaan zijn tijdelijk uitgeschakeld.'},
  {status:503, headers:{'Cache-Control':'no-store'}});

export default {
  async fetch(request,env,ctx) {
    const path = new URL(request.url).pathname;
    const pilot = env.PORTAL_STAGE === 'preparation' && env.ENVIRONMENT === 'production';
    const catalogue = (pilot || env.PORTAL_STAGE === 'catalogue') && env.ENVIRONMENT === 'production';
    if (path === '/internal/4tparts/connection-status') {
      const key = request.headers.get('X-Release-Check');
      if (request.method !== 'GET' || env.ENVIRONMENT !== 'production' || (!catalogue && env.PORTAL_STAGE !== 'preview') ||
          env.ERP_CHECKOUT_LIVE_ENABLED !== 'false' || !/^[0-9a-f]{64}$/.test(key || '') ||
          key !== env.RELEASE_CHECK_KEY || request.headers.has('X-Portal-Proxy')) return new Response(null, {status:404});
      const report = await connectionReport(env, !catalogue);
      return Response.json({scope: catalogue ? 'native' : 'installation', ...report}, {
        status: Object.values(report.checks).every(Boolean) ? 200 : 503, headers: {'Cache-Control': 'no-store'},
      });
    }
    if (path === '/health' && request.method === 'GET') return gateway.fetch(request,env,ctx);
    if (!env.PORTAL_PROXY_KEY || request.headers.get('X-Portal-Proxy') !== env.PORTAL_PROXY_KEY) return held();
    if (path === '/internal/4tparts/preparation') {
      if (!pilot || request.method !== 'GET' || env.ERP_CHECKOUT_LIVE_ENABLED !== 'false') return held();
      if (!(await preparationReady(env))) return held();
      const report = await connectionReport(env);
      return Object.values(report.checks).every(Boolean) ? new Response(null, {status:204}) : held();
    }
    const headers = new Headers(request.headers);
    headers.delete('X-Portal-Proxy');
    headers.delete('Cookie');
    if (env.PORTAL_STAGE !== 'erp' || env.ERP_CHECKOUT_LIVE_ENABLED !== 'true') {
      // Never accept a legacy checkout or mutate the legacy catalogue during the switchover.
      const session = request.method === 'POST' && sessions.has(path);
      const read = request.method === 'GET' && (path === '/auth/profile' || /^\/(?:api\/(?:products|categories|invoices)|admin\/(?:users|invoices))(?:\/[a-zA-Z0-9_.-]+)*$/.test(path));
      const operatorRead = catalogue && request.method === 'GET' &&
        ['/api/commerce/operator/catalog','/api/commerce/operator/channel-stock','/admin/checkout/connections'].includes(path);
      const prepare = pilot && (
        (request.method === 'POST' && (['/api/images','/auth/register','/api/commerce/operator/catalog',
          '/api/categories','/api/categories/reorder'].includes(path) ||
          /^\/admin\/users\/[a-f0-9-]{36}\/verify$/.test(path) ||
          /^\/api\/categories\/[a-zA-Z0-9_-]+\/toggle-active$/.test(path))) ||
        (['PATCH','PUT'].includes(request.method) && /^\/api\/categories\/[a-zA-Z0-9_-]+$/.test(path)) ||
        (request.method === 'PATCH' && path === '/auth/profile') ||
        (request.method === 'PUT' && /^\/admin\/users\/[a-f0-9-]{36}$/.test(path))
      );
      if ((!catalogue && env.PORTAL_STAGE !== 'preview') || env.ERP_CHECKOUT_LIVE_ENABLED !== 'false' ||
          !(session || read || operatorRead || prepare)) return held();
      if (pilot && (prepare || session || path === '/auth/profile' || path === '/admin/users') &&
          !(await preparationReady(env))) {
        if (prepare) return held();
        // Keep the existing read-only portal usable while the ERP image is awaiting installation.
        env = {...env, PORTAL_STAGE:'catalogue'};
      }
    }
    return gateway.fetch(new Request(request,{headers}),env,ctx);
  }
};
