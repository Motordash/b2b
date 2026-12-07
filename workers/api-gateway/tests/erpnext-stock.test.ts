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
    ENVIRONMENT: 'production',
    ERPNEXT_STOCK_PREVIEW_ENABLED: 'true',
    ERPNEXT_URL: 'https://erp.motordash.be',
    ERPNEXT_ACCESS_CLIENT_ID: 'fixture-client',
    ERPNEXT_ACCESS_CLIENT_SECRET: 'fixture-secret',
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
    expect(url.origin).toBe('https://erp.motordash.be');
    expect(init).toMatchObject({
      method: 'GET',
      redirect: 'manual',
      cf: { cacheTtlByStatus: { '200-599': -1 } },
      headers: {
        'CF-Access-Client-Id': 'fixture-client',
        'CF-Access-Client-Secret': 'fixture-secret',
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

it.each([
  { ERPNEXT_ACCESS_CLIENT_ID: '' },
  { ERPNEXT_ACCESS_CLIENT_SECRET: '' },
  { ERPNEXT_READ_TOKEN: '' },
  { ERPNEXT_URL: 'https://other.invalid' },
  { ERPNEXT_URL: 'http://erp.motordash.be' },
  { ERPNEXT_URL: 'http://localhost:8000' },
])('fails closed on invalid production configuration %j', async (override) => {
  Object.assign(env, override);
  const upstream = vi.fn();
  vi.stubGlobal('fetch', upstream);
  expect((await request('b2b-1')).status).toBe(503);
  expect(upstream).not.toHaveBeenCalled();
});

it.each([
  ['B2C_ONLY', 0, 10, 0, 0, 10],
  [null, 0, 10, 0, 0, 10],
  ['SHARED', 0, 1, 0, 1, 1],
  ['B2B_PERCENT', 30, 11, 0, 3, 8],
  ['B2B_PERCENT', 20, 10, 0, 2, 8],
  ['B2B_UNITS', 8, 3, 0, 3, 0],
  ['B2B_UNITS', 3, 10, 0, 3, 7],
  ['B2B_PERCENT', 130, 10, 0, null, null],
  ['SHARED', 0, 10, 2, null, null],
])('previews %s with value %s and stock %s (reserved %s)', async (mode, value, total, reserved, b2b, b2c) => {
  env.ERPNEXT_CHANNEL_PREVIEW_ENABLED = 'true';
  vi.stubGlobal('fetch', vi.fn(async (address: string) => {
    const url = new URL(address);
    if (url.pathname.endsWith('/Item')) {
      expect(JSON.parse(url.searchParams.get('fields')!)).toContain('custom_channel_stock_mode');
      return Response.json({ data: [{ ...erpItem, custom_channel_stock_mode: mode, custom_channel_stock_value: value }] });
    }
    return Response.json({ data: [{ ...bin, actual_qty: total, reserved_qty: reserved, reserved_stock: 0 }] });
  }));
  expect(await (await request('b2b-1')).json()).toMatchObject({
    comparison_only: true, items: [{ channel_preview: { b2b, b2c } }],
  });
});

it('reads Item and Bin over a loopback HTTP fixture with only the local test credential', async () => {
  const { createServer } = await import('node:http');
  const calls: string[] = [];
  const server = createServer((incoming, response) => {
    const path = new URL(incoming.url!, 'http://localhost').pathname;
    calls.push(path);
    if (incoming.method !== 'GET' || incoming.headers.authorization !== 'token test-key:test-secret' ||
        incoming.headers['cf-access-client-secret'] || incoming.headers['cf-access-client-id']) {
      response.writeHead(403).end();
      return;
    }
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({data: path === '/api/resource/Item' ? [erpItem] : [bin]}));
  });
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing fixture port');
    env.ENVIRONMENT = 'development';
    env.ERPNEXT_URL = 'http://127.0.0.1:' + address.port;
    const response = await request('b2b-1');
    expect(response.status).toBe(200);
    expect((await response.json()).items[0].erpnext.actual_qty).toBe(12);
    expect(calls).toEqual(['/api/resource/Item', '/api/resource/Bin']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
