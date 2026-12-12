import { afterEach, expect, it, vi } from 'vitest';
import { checkErpConnection, erpCheckoutMode, requestErpCatalog, saveChannelPolicy } from '@b2b/types';
import { saveProductPhoto } from '../src/routes/product-photo';

const profile = {
  ENVIRONMENT: 'production', PORTAL_STAGE: 'preparation', ERP_CHECKOUT_LIVE_ENABLED: 'false',
  ERP_CHECKOUT_ORIGIN: 'https://b2b-erp.motordash.be', ERPNEXT_ACCESS_CLIENT_ID: 'gateway',
  ERPNEXT_ACCESS_CLIENT_SECRET: 'fixture', ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN: 'admin',
} as const;

afterEach(() => vi.unstubAllGlobals());

it('requires acknowledgement from the deployed site and permits no channel change', async () => {
  const post = vi.fn().mockResolvedValueOnce(Response.json({role:'gateway',mode:'production'}))
    .mockResolvedValueOnce(Response.json({role:'gateway',mode:'production',preparation:true}))
    .mockResolvedValueOnce(Response.json({product:{item_code:'TP-1'}}));
  vi.stubGlobal('fetch', post);
  expect(await checkErpConnection(profile,'gateway',false,true)).toBe(false);
  expect(await checkErpConnection(profile,'gateway',false,true)).toBe(true);
  await requestErpCatalog(profile,'catalog_save',{item:'TP-1'});
  expect(post.mock.calls[2][0]).toBe(profile.ERP_CHECKOUT_ORIGIN + '/checkout/reserve?view=catalog_save');
  expect(post.mock.calls[2][1].headers['X-Checkout-Channel-Key']).toBe('admin');
  expect(erpCheckoutMode(profile)).toBeUndefined();
  await expect(saveChannelPolicy(profile,{item:'TP-1',revision:'x',mode:'SHARED',value:0})).rejects.toThrow();
  expect(post).toHaveBeenCalledTimes(3);
});

it('ignores local names and rejects oversized and mislabeled uploads before writing', async () => {
  const put = vi.fn();
  const send = (body: Uint8Array, type='image/jpeg') => saveProductPhoto(
    new Request('https://gateway.internal/api/images?filename=private.jpg',
      {method:'POST', headers:{'Content-Type':type}, body}), {put} as unknown as R2Bucket);
  expect((await send(new Uint8Array(10*1024*1024+1))).status).toBe(413);
  expect((await send(new TextEncoder().encode('<html>'))).status).toBe(415);
  expect((await send(new Uint8Array([255,216,255,1]), 'image/webp')).status).toBe(415);
  expect(put).not.toHaveBeenCalled();
  const res = await send(new Uint8Array([255,216,255,1]));
  expect(res.status).toBe(200);
  expect(put.mock.calls[0][0]).toMatch(/^products\/[a-f0-9-]{36}\.jpeg$/);
  expect(await res.text()).not.toContain('private');
});
