import { Hono } from 'hono';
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
  if (c.env.ERPNEXT_STOCK_PREVIEW_ENABLED !== 'true')
    throw new PreviewError('ERPNEXT_STOCK_PREVIEW_DISABLED', 404);
  const key = `erpnext-stock:${c.get('user').userId}`;
  if (!(await c.env.COMMERCE_LIMITER?.limit({ key }))?.success)
    throw new PreviewError('COMMERCE_RATE_LIMITED', 429);
  const ids = productBatch(await bodyJSON(c.req.raw));
  c.header('Cache-Control', 'no-store');
  return c.json(await previewErpNextStock(c.env, ids));
});

export default routes;
