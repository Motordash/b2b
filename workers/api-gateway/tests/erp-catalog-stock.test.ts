import { afterEach, expect, it, vi } from 'vitest';
import type { Env } from '../src/types';
import products from '../src/routes/products.routes';

const fixture = vi.hoisted(() => ({
  product: { id: 'fixture', inventory: { stock: 77 } },
  getProducts: vi.fn(),
}));
vi.mock('@b2b/db', async importOriginal => ({...await importOriginal<typeof import('@b2b/db')>(), createDb: () => ({})}));
vi.mock('@b2b/db/operations', () => ({
  getProductWithDetails: async () => fixture.product,
  getProducts: fixture.getProducts,
  getInventoryByProductId: async () => fixture.product.inventory,
  getProductsByCategory: async () => [fixture.product],
}));
const env = {
  ENVIRONMENT: 'development', ERP_CHECKOUT_ENABLED: 'true',
  ERP_CHECKOUT_ORIGIN: 'http://127.0.0.1:8000', ERP_CHECKOUT_TOKEN: 'fixture',
} as Env;
afterEach(() => vi.unstubAllGlobals());

it('takes visible stock from the ERP reservation origin without exposing its metadata', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({available:{fixture:3}})));
  const response = await products.request('/fixture', {}, env);
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toMatchObject({stock:3, in_stock:1, inventory:{stock:3}});
  expect(fetch).toHaveBeenCalledWith(env.ERP_CHECKOUT_ORIGIN + '/checkout/reserve?view=availability',
    expect.objectContaining({body:JSON.stringify({products:['fixture']})}));
});

it('uses ERP availability before paginating the in-stock filter', async () => {
  fixture.getProducts.mockResolvedValue({products:[fixture.product],total:1});
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({available:{fixture:2, sold:0}})));
  const response = await products.request('/?in_stock=true&limit=1', {}, env);
  expect(response.status).toBe(200);
  expect(fixture.getProducts).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    inStockOnly:false, productIds:['fixture'], limit:1,
  }));
  expect(await response.json()).toMatchObject({products:[{stock:2}],total:1});
});

it('fails closed if the ERP stock check is unavailable', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, {status:503})));
  expect((await products.request('/fixture', {}, env)).status).toBe(503);
  const legacy = await products.request('/fixture', {}, {...env, ERP_CHECKOUT_ENABLED:'false'});
  expect(await legacy.json()).toMatchObject({stock:77});
});
