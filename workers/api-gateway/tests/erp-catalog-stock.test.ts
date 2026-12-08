import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ContextVariables, Env } from '../src/types';
import products from '../src/routes/products.routes';

let sqlite: DatabaseSync;
let env: Env;
const sqlLog: string[] = [];
const catalog = new Hono<{ Bindings: Env; Variables: ContextVariables }>();
catalog.use('*', async (c, next) => {
  c.set('user', { role:'admin' } as ContextVariables['user']);
  await next();
});
catalog.route('/', products);

const core = readFileSync(new URL('../../../migrations/001_initial_schema.sql', import.meta.url), 'utf8');
const legacyStock = readFileSync(new URL('../../../migrations/010_rebuild_inventory_clean.sql', import.meta.url), 'utf8');
function table(name: string, sql = core) {
  const ddl = sql.match(new RegExp(`CREATE TABLE (?:IF NOT EXISTS )?${name} (?:.|\\n)*?\\n\\);`))?.[0];
  if (!ddl) throw new Error(`Missing schema for ${name}`);
  sqlite.exec(ddl);
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  sqlLog.length = 0;
  for (const name of ['products', 'product_images', 'product_specifications', 'product_tags', 'product_dimensions']) table(name);
  sqlite.exec('ALTER TABLE products ADD COLUMN b2b_sku TEXT; ALTER TABLE products ADD COLUMN barcode TEXT;');
  sqlite.exec("INSERT INTO products(id,name,price,category_id) VALUES ('fixture','B2B fixture',3,'sample'), ('sold','Other fixture',2,'sample')");
  const DB = {
    prepare(sql: string) {
      sqlLog.push(sql);
      return {bind(...params: string[]) {
        return {
          async raw() {
            const statement = sqlite.prepare(sql);
            statement.setReturnArrays(true);
            return statement.all(...params);
          },
          async all() { return {results: sqlite.prepare(sql).all(...params)}; },
          async run() { sqlite.prepare(sql).run(...params); return {success:true}; },
        };
      }};
    },
  };
  env = { DB, ENVIRONMENT:'development', ERP_CHECKOUT_ENABLED:'true',
    ERP_CHECKOUT_ORIGIN:'http://127.0.0.1:8000', ERP_CHECKOUT_TOKEN:'fixture' } as unknown as Env;
});
afterEach(() => {vi.unstubAllGlobals();sqlite.close()});

it('takes detail and category stock and the permanent variant from ERP without a D1 inventory table', async () => {
  vi.stubGlobal('fetch', vi.fn(async (_url, init: RequestInit) => {
    const request = JSON.parse(String(init.body));
    const stocks = {fixture:3, sold:0};
    return Response.json({available:Object.fromEntries(request.products.map((id: keyof typeof stocks) => [id, stocks[id]])),
      variants:{fixture:'gid://shopify/ProductVariant/123'}});
  }));
  const detail = await products.request('/fixture', {}, env);
  expect(detail.status).toBe(200);
  expect(detail.headers.get('Cache-Control')).toBe('no-store');
  expect(await detail.json()).toMatchObject({stock_source:'erpnext',stock:3,in_stock:1,inventory:{stock:3,shopify_variant_id:'123'}});
  const category = await products.request('/category/sample', {}, env);
  expect(category.status).toBe(200);
  expect((await category.json()).products).toEqual(expect.arrayContaining([expect.objectContaining({id:'fixture',stock:3}),expect.objectContaining({id:'sold',stock:0})]));
  expect(sqlLog.every(sql => !sql.includes('product_inventory'))).toBe(true);
});

it('uses ERP availability before paginating the in-stock filter', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({available:{fixture:2, sold:0},variants:{}})));
  const response = await products.request('/?in_stock=true&limit=1', {}, env);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({products:[{id:'fixture',stock:2}],total:1});
  expect(sqlLog.every(sql => !sql.includes('product_inventory'))).toBe(true);
});

it('changes catalogue settings without persisting stock in ERP mode', async () => {
  const put = (method: string, body: object) => ({method,body:JSON.stringify(body)});
  const created = await catalog.request('/', put('POST', {id:'new',name:'Presentation',price:0,b2b_sku:'TEST',barcode:'1234',stock:99}), env);
  expect(created.status).toBe(201);
  expect(await created.json()).toMatchObject({id:'new',stock_source:'erpnext',inventory:null});
  const updated = await catalog.request('/new', put('PATCH',{name:'Presentation updated',stock:55}),env);
  expect(updated.status).toBe(200);
  expect(await updated.json()).toMatchObject({name:'Presentation updated',inventory:null});
  expect((await catalog.request('/new', {method:'DELETE'}, env)).status).toBe(200);
  expect(sqlLog.every(sql => !sql.includes('product_inventory'))).toBe(true);
});

it('fails closed on ERP outage and keeps the previous stock behavior for legacy catalogues', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, {status:503})));
  expect((await products.request('/fixture', {}, env)).status).toBe(503);
  table('product_inventory', legacyStock);
  sqlite.exec("INSERT INTO product_inventory(product_id,stock) VALUES ('fixture',77)");
  const legacy = await products.request('/fixture', {}, {...env, ERP_CHECKOUT_ENABLED:'false'});
  expect(await legacy.json()).toMatchObject({stock:77});
});
