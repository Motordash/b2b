import { afterEach, expect, it, vi } from 'vitest';
import type { ContextVariables, Env } from '../src/types';
import routes from '../src/commerce/stock-preview.routes';

vi.mock('../src/middleware/auth', () => ({
  adminMiddleware: async (c: { req: { header: (key: string) => string | undefined }; set: (key: string, value: unknown) => void; json: (body: object, status: number) => Response }, next: () => Promise<void>) => {
    if (c.req.header('Authorization') !== 'Bearer admin-fixture') return c.json({error:'forbidden'}, 403);
    c.set('user', {userId:'stock-admin'} as ContextVariables['user']);
    await next();
  },
}));
const env = {
  ENVIRONMENT:'development', ERP_CHECKOUT_ORIGIN:'http://127.0.0.1:8000',
  ERP_CHECKOUT_TOKEN:'gateway-fixture', ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN:'channel-fixture',
  COMMERCE_LIMITER:{limit:async () => ({success:true})},
} as Env;
const url = '/operator/channel-stock';
const header = {Authorization:'Bearer admin-fixture'};
const mark = {mode:'B2B_PERCENT',value:30,revision:'2026-12-08 16:00:00.000000'};
const patch = (body: object, headers = header) => ({method:'PATCH', headers, body:JSON.stringify(body)});
afterEach(() => vi.unstubAllGlobals());

it('filters the ERP index for an authenticated operator and forwards the distinct channel credential', async () => {
  const fetch = vi.fn(async () => Response.json({items:[],next:null}));
  vi.stubGlobal('fetch', fetch);
  const response = await routes.request(`${url}?q=sprocket&mode=B2C_ONLY&after=TP-00039`, {headers:header}, env);
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(fetch).toHaveBeenCalledWith(env.ERP_CHECKOUT_ORIGIN + '/checkout/reserve?view=channel-list', expect.objectContaining({
    method:'POST', redirect:'manual', headers:expect.objectContaining({'X-Checkout-Channel-Key':'channel-fixture'}),
    body:JSON.stringify({q:'sprocket',mode:'B2C_ONLY',after:'TP-00039'}),
  }));
});

it('rejects unauthorized and invalid writes before making an ERP request', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect((await routes.request(`${url}/TP-01997`, patch(mark, {Authorization:'Bearer buyer'}), env)).status).toBe(403);
  expect((await routes.request(`${url}/TP-01997`, patch({...mark,value:120}), env)).status).toBe(422);
  expect((await routes.request(`${url}/invalid%20item`, patch(mark), env)).status).toBe(422);
  expect((await routes.request(`${url}/TP-01997`, patch(mark), {...env,ENVIRONMENT:'production'})).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

it.each(['TP-01997', 'B2B-0917c216-453a-4aa3-ab96-eaf696077a16'])('edits the ERP stock rule for %s and rejects a stale edit', async item => {
  const saved = {item, ...mark, state:'pending'};
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({item:saved})).mockResolvedValueOnce(new Response(null,{status:409}));
  vi.stubGlobal('fetch', fetch);
  const first = await routes.request(`${url}/${item}`, patch(mark), env);
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({item:saved});
  expect(fetch).toHaveBeenCalledWith(env.ERP_CHECKOUT_ORIGIN + '/checkout/reserve?view=channel-save', expect.objectContaining({
    body:JSON.stringify({item, ...mark}),
  }));
  expect((await routes.request(`${url}/${item}`, patch(mark), env)).status).toBe(409);
});
