import { Hono } from 'hono';
import { expect, it } from 'vitest';
import type { ContextVariables, Env } from '../src/types';
import products from '../src/routes/products.routes';

it.each([['POST', '/'], ['PATCH', '/test'], ['DELETE', '/test']])(
  'rejects a customer before %s changes the catalog or inventory', async (method, path) => {
    const app = new Hono<{ Bindings: Env; Variables: ContextVariables }>();
    app.use('*', async (c, next) => {
      c.set('user', { role: 'customer' } as ContextVariables['user']);
      await next();
    });
    app.route('/', products);
    expect((await app.request(path, { method })).status).toBe(403);
  }
);
