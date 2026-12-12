import { erpPreparation } from '@b2b/types';
import { Hono, type MiddlewareHandler } from 'hono';
import {
  channelModes,
  listChannelPolicies,
  saveChannelPolicy,
  InvalidChannelPolicy,
  requestErpCatalog,
  type ChannelMode,
  erpFeatureEnabled,
  erpCheckoutMode,
  erpCataloguePreview,
} from '@b2b/types';
import type { Env, ContextVariables } from '../types';
import { adminMiddleware } from '../middleware/auth';
import { previewErpNextStock } from './erpnext-stock';
import { PreviewError } from './preview-error';

const routes = new Hono<{ Bindings: Env; Variables: ContextVariables }>();
routes.onError((error, c) =>
  error instanceof PreviewError
    ? c.json({ error: error.code }, error.status)
    : c.json({ error: 'ERPNEXT_STOCK_UNAVAILABLE' }, 503)
);

async function bodyJSON(request: Request) {
  // Bounded stream, not just a claimed Content-Length.
  if (Number(request.headers.get('Content-Length') ?? 0) > 65536)
    throw new PreviewError('REQUEST_TOO_LARGE', 422);
  const reader = request.body?.getReader();
  if (!reader) throw new PreviewError('BODY_REQUIRED', 422);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const r = await reader.read();
    if (r.done) break;
    bytes += r.value.length;
    if (bytes > 65536) {
      await reader.cancel();
      throw new PreviewError('REQUEST_TOO_LARGE', 422);
    }
    chunks.push(r.value);
  }
  const joined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(joined));
  } catch {
    throw new PreviewError('INVALID_JSON', 422);
  }
}
function productBatch(body: unknown): string[] {
  const ids = (body as { product_ids?: unknown } | null)?.product_ids;
  if (
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > 50 ||
    ids.some((id) => typeof id !== 'string' || !id.trim() || id.length > 200) ||
    new Set(ids).size !== ids.length
  )
    throw new PreviewError('INVALID_PRODUCT_BATCH', 422);
  return ids;
}

routes.post('/operator/erpnext-stock', adminMiddleware, async (c) => {
  if (erpFeatureEnabled(c.env, c.env.ERP_CHECKOUT_ENABLED) || c.env.ERPNEXT_STOCK_PREVIEW_ENABLED !== 'true')
    throw new PreviewError('ERPNEXT_STOCK_PREVIEW_DISABLED', 404);
  const key = `erpnext-stock:${c.get('user').userId}`;
  if (!(await c.env.COMMERCE_LIMITER?.limit({ key }))?.success)
    throw new PreviewError('COMMERCE_RATE_LIMITED', 429);
  const ids = productBatch(await bodyJSON(c.req.raw));
  c.header('Cache-Control', 'no-store');
  return c.json(await previewErpNextStock(c.env, ids));
});

const channelAdmin: MiddlewareHandler<{ Bindings: Env; Variables: ContextVariables }> = async (c, next) => {
  const preview = (c.req.method === 'GET' && erpCataloguePreview(c.env)) ||
    (c.req.method === 'POST' && erpPreparation(c.env));
  if ((!erpCheckoutMode(c.env) && !preview) || !c.env.ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN)
    throw new PreviewError('CHANNEL_STOCK_DISABLED', 404);
  const key = `channel-stock:${c.get('user').userId}`;
  if (!(await c.env.COMMERCE_LIMITER?.limit({ key }))?.success)
    throw new PreviewError('COMMERCE_RATE_LIMITED', 429);
  c.header('Cache-Control', 'no-store');
  await next();
};

routes.get('/operator/channel-stock', adminMiddleware, channelAdmin, async (c) => {
  const q = c.req.query('q')?.trim() ?? '';
  const mode = c.req.query('mode') ?? '';
  const after = c.req.query('after') ?? '';
  if (q.length > 100 || after.length > 140 || (mode !== '' && !channelModes.includes(mode as ChannelMode)))
    throw new PreviewError('INVALID_CHANNEL_FILTER', 422);
  return c.json(await listChannelPolicies(c.env, {q, mode, after}));
});

routes.patch('/operator/channel-stock/:item', adminMiddleware, channelAdmin, async (c) => {
  const item = c.req.param('item');
  const body: unknown = await bodyJSON(c.req.raw);
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,139}$/.test(item) || !body || typeof body !== 'object' || Array.isArray(body))
    throw new PreviewError('INVALID_CHANNEL_POLICY', 422);
  const {mode, value, revision} = body as Record<string, unknown>;
  if (typeof mode !== 'string' || !channelModes.includes(mode as ChannelMode) ||
      typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > (mode === 'B2B_PERCENT' ? 100 : 1000000) ||
      ((mode === 'SHARED' || mode === 'B2C_ONLY') && value !== 0) ||
      typeof revision !== 'string' || !revision || revision.length > 40)
    throw new PreviewError('INVALID_CHANNEL_POLICY', 422);
  try {
    const saved = await saveChannelPolicy(c.env, {item, mode: mode as ChannelMode, value, revision});
    if (!saved) return c.json({error: 'CHANNEL_STOCK_CONFLICT'}, 409);
    return c.json({item: saved});
  } catch (error) {
    if (error instanceof InvalidChannelPolicy) throw new PreviewError('INVALID_CHANNEL_POLICY', 422);
    throw error;
  }
});

routes.get('/operator/catalog', adminMiddleware, channelAdmin, async (c) => {
  if (!erpCataloguePreview(c.env) && !erpFeatureEnabled(c.env, c.env.ERP_CATALOG_ENABLED)) return c.json({error: 'CATALOG_DISABLED'}, 404);
  const filters = c.req.query();
  const result = await requestErpCatalog(c.env, 'catalog_admin_list', {
    q: filters.q ?? '', limit: 30, offset: Number(filters.offset ?? 0),
    ...(filters.published === undefined ? {} : {published: filters.published === 'true'}),
  });
  return result ? c.json(result) : c.json({error: 'CATALOG_FILTER'}, 422);
});

routes.post('/operator/catalog', adminMiddleware, channelAdmin, async (c) => {
  if (!erpPreparation(c.env) && !erpFeatureEnabled(c.env, c.env.ERP_CATALOG_ENABLED)) return c.json({error: 'CATALOG_DISABLED'}, 404);
  const body: unknown = await bodyJSON(c.req.raw);
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new PreviewError('INVALID_CATALOG_PRODUCT', 422);
  try {
    const result = await requestErpCatalog(c.env, 'catalog_save', body as Record<string, unknown>);
    return result ? c.json(result) : c.json({error: 'CATALOG_CONFLICT'}, 409);
  } catch (error) {
    if (error instanceof InvalidChannelPolicy) throw new PreviewError('INVALID_CATALOG_PRODUCT', 422);
    throw error;
  }
});

export default routes;
