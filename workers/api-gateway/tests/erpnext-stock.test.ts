import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MiddlewareHandler } from 'hono';
import type { ContextVariables, Env } from '../src/types';
import routes from '../src/commerce/stock-preview.routes';
import { DatabaseSync } from 'node:sqlite';

const user = vi.hoisted(() => ({
  userId: 'test-admin',
  role: 'admin' as 'admin' | 'customer',
  isVerified: true,
  isActive: true,
  email: 'test@example.invalid',
  stripeCustomerId: null,
  firstName: null,
  lastName: null,
  companyName: null,
}));
type Middleware = MiddlewareHandler<{ Bindings: Env; Variables: ContextVariables }>;
vi.mock('../src/middleware/auth', () => {
  const adminMiddleware: Middleware = async (context, next) => {
    context.set('user', user);
    if (user.role !== 'admin') return context.json({ error: 'forbidden' }, 403);
    await next();
  };
  return { adminMiddleware };
});

const warehouse = 'Sellable - MD';
const erpItem = {
  item_code: 'TP-01234',
  custom_shopify_variant_id: 'gid://shopify/ProductVariant/123',
  disabled: 0,
  is_stock_item: 1,
  stock_uom: 'Nos',
};
const bin = {
  item_code: erpItem.item_code,
  warehouse,
  actual_qty: 12,
  reserved_qty: 4,
  reserved_stock: 3,
};

let sqlite: DatabaseSync;
let env: Env;
const request = (...ids: string[]) =>
  routes.request(
    '/operator/erpnext-stock',
    { method: 'POST', body: JSON.stringify({ product_ids: ids }) },
    env
  );

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE product_inventory (
      product_id TEXT PRIMARY KEY, stock INTEGER, shopify_product_id TEXT, shopify_variant_id TEXT,
      shopify_inventory_item_id TEXT, shopify_location_id TEXT, sync_enabled INTEGER,
      last_synced_at TEXT, sync_error TEXT, created_at TEXT, updated_at TEXT
    );
  `);
  const db = {
    prepare(sql: string) {
      return {
        bind(...params: string[]) {
          return { raw: async () => sqlite.prepare(sql).all(...params).map(Object.values) };
        },
      };
    },
  };
  user.role = 'admin';
  env = {
    DB: db,
    ENVIRONMENT: 'development',
    ERPNEXT_STOCK_PREVIEW_ENABLED: 'true',
    ERPNEXT_URL: 'https://erp-test.invalid',
    ERPNEXT_READ_TOKEN: 'test-key:test-secret',
    ERPNEXT_STOCK_WAREHOUSE: warehouse,
    COMMERCE_LIMITER: { limit: async () => ({ success: true }) },
  } as unknown as Env;
  sqlite.exec(`
    INSERT INTO product_inventory (product_id, stock, shopify_variant_id, sync_enabled, last_synced_at)
    VALUES ('b2b-1', 7, '123', 1, '2026-11-12T12:00:00Z');
  `);
});
afterEach(() => {
  vi.unstubAllGlobals();
  sqlite.close();
});

it('reads ERPNext with an exact variant and warehouse and reports both reservation fields', async () => {
  const fetchERP = vi.fn(async (address: string, init?: RequestInit) => {
    const url = new URL(address);
    expect(url.origin).toBe('https://erp-test.invalid');
    expect(init).toMatchObject({
      method: 'GET',
      redirect: 'manual',
      cf: { cacheTtlByStatus: { '200-599': -1 } },
      headers: {
        Authorization: 'token test-key:test-secret',
        'Cache-Control': 'no-cache, no-store',
      },
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const filters = JSON.parse(url.searchParams.get('filters')!);
    if (url.pathname === '/api/resource/Item') {
      expect(filters).toEqual([
        ['custom_shopify_variant_id', 'in', ['123', 'gid://shopify/ProductVariant/123']],
      ]);
      return Response.json({ data: [erpItem] });
    }
    expect(url.pathname).toBe('/api/resource/Bin');
    expect(filters).toEqual([
      ['warehouse', '=', warehouse],
      ['item_code', 'in', [erpItem.item_code]],
    ]);
    return Response.json({ data: [bin] });
  });
  vi.stubGlobal('fetch', fetchERP);
  const response = await request('b2b-1', 'unknown');
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toMatchObject({
    comparison_only: true,
    warehouse,
    items: [
      {
        product_id: 'b2b-1',
        shopify_variant_id: '123',
        b2b: { stock: 7, shopify_sync_enabled: true, last_synced_at: '2026-11-12T12:00:00Z' },
        erpnext: {
          item_code: erpItem.item_code,
          stock_uom: 'Nos',
          actual_qty: 12,
          reserved_qty: 4,
          reserved_stock: 3,
        },
        reason_code: null,
      },
      { product_id: 'unknown', erpnext: null, reason_code: 'B2B_INVENTORY_NOT_FOUND' },
    ],
  });
  expect(fetchERP).toHaveBeenCalledTimes(2);
  expect(sqlite.prepare('SELECT stock FROM product_inventory').get()).toMatchObject({
    stock: 7,
  });
  expect(sqlite.prepare('SELECT total_changes() AS n').get()).toMatchObject({ n: 1 });
});

it('rejects disabled access, customers and malformed batches before making an upstream request', async () => {
  const fetchERP = vi.fn();
  vi.stubGlobal('fetch', fetchERP);
  user.role = 'customer';
  expect((await request('b2b-1')).status).toBe(403);
  user.role = 'admin';
  delete env.ERPNEXT_STOCK_PREVIEW_ENABLED;
  expect((await request('b2b-1')).status).toBe(404);
  env.ERPNEXT_STOCK_PREVIEW_ENABLED = 'true';
  expect((await request('b2b-1', 'b2b-1')).status).toBe(422);
  env.COMMERCE_LIMITER = { limit: async () => ({ success: false }) };
  expect((await request('b2b-1')).status).toBe(429);
  expect(fetchERP).not.toHaveBeenCalled();
});

it('treats duplicate ERP mappings across numeric and full Shopify IDs as conflicts', async () => {
  const fetchERP = vi.fn(async () =>
    Response.json({
      data: [erpItem, { ...erpItem, item_code: 'TP-01235', custom_shopify_variant_id: '123' }],
    })
  );
  vi.stubGlobal('fetch', fetchERP);
  const response = await request('b2b-1');
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    items: [{ erpnext: null, reason_code: 'ERPNEXT_ITEM_MAPPING_CONFLICT' }],
  });
  expect(fetchERP).toHaveBeenCalledTimes(1);
});

it.each([
  { rows: [], reason: 'ERPNEXT_BIN_NOT_FOUND' },
  { rows: [bin, bin], reason: 'ERPNEXT_BIN_CONFLICT' },
  { rows: [{ ...bin, reserved_stock: null }], reason: 'ERPNEXT_BIN_QUANTITIES_INVALID' },
])('reports $reason without treating an unknown ERP quantity as zero', async ({ rows, reason }) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json({ data: new URL(url).pathname.endsWith('/Item') ? [erpItem] : rows })
    )
  );
  const response = await request('b2b-1');
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ items: [{ erpnext: null, reason_code: reason }] });
});

it('returns an ERPNext error on redirects and keeps the upstream response private', async () => {
  const fetchERP = vi.fn(async () => Response.redirect('https://redirect.invalid/'));
  vi.stubGlobal('fetch', fetchERP);
  const response = await request('b2b-1');
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'ERPNEXT_STOCK_UNAVAILABLE' });
  expect(fetchERP).toHaveBeenCalledTimes(1);
});
