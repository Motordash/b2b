import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import type { ProductWithRelations } from '@/types/product';
import { useCartStore } from '@/stores/cart';
import { readCatalog, rememberDisplay } from './catalog';
import { canReorder } from './history';
import {
  catalogPage,
  normalizeCode,
  parseRows,
  publishedProducts,
  resolveRows,
} from './quickOrder';
import { useQuickOrder } from './useQuickOrder';

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({}) }));

function part(id = 'a', stock = 8) {
  return {
    id,
    name: 'Achtertandwiel',
    price: 7.9,
    b2b_sku: 'TP-00075',
    barcode: '0540000000075',
    part_number: 'DAX-36T',
    inventory: { stock },
    in_stock: stock ? 1 : 0,
    min_order_quantity: 1,
  } as ProductWithRelations;
}

describe('quick order catalogue', () => {
  it('starts in list view and respects an explicit URL or stored mode', () => {
    expect(readCatalog({}, '').view).toBe('list');
    rememberDisplay({ view: 'grid', size: 48 });
    expect(localStorage.setItem).toHaveBeenCalledWith('4tparts.catalog.view', 'grid');
    vi.mocked(localStorage.getItem).mockImplementation((key) =>
      key.endsWith('size') ? '48' : 'grid'
    );
    expect(readCatalog({}, '').size).toBe(48);
    expect(readCatalog({ size: '24' }, '').size).toBe(24);
    expect(readCatalog({}, '').view).toBe('grid');
    expect(readCatalog({ view: 'list' }, '').view).toBe('list');
    expect(normalizeCode('tp75')).toBe('TP-00075');
    expect(normalizeCode('TP-75 38T')).toBe('TP-75 38T');
  });
  it('tries a workshop synonym only for an empty result and preserves the filters', async () => {
    const query = new URLSearchParams(
      'search=Schakelpook&category_id=cat&limit=12&offset=0&in_stock=true'
    );
    const page = { products: [part()], total: 1 };
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ products: [], total: 0 }))
      .mockResolvedValueOnce(Response.json(page))
      .mockResolvedValueOnce(Response.json(page));
    expect(await catalogPage(request, query, new AbortController().signal)).toEqual(page);
    expect(request.mock.calls[1]?.[0]).toContain(
      'search=gear+lever&category_id=cat&limit=12&offset=0&in_stock=true'
    );
    await catalogPage(request, query, new AbortController().signal);
    expect(request).toHaveBeenCalledTimes(3);
  });
  it('detects an exact barcode after the first page without losing filters', async () => {
    const req = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ products: [{ ...part('b'), barcode: '1' }], total: 2 })
      )
      .mockResolvedValueOnce(Response.json({ products: [part()], total: 2 }));
    const query = new URLSearchParams('search=0540000000075&in_stock=true&limit=12&offset=0');
    expect((await catalogPage(req, query, new AbortController().signal)).products).toEqual([
      part(),
    ]);
    expect(req.mock.calls[1]?.[0]).toContain('in_stock=true&limit=100&offset=1');
  });
  it('rejects a partial catalogue when a page fails or is duplicated', async () => {
    for (const result of [
      new Response(null, { status: 503 }),
      Response.json({ products: [], total: 2 }),
      Response.json({ products: [part()], total: 2 }),
    ]) {
      const request = vi
        .fn()
        .mockResolvedValueOnce(Response.json({ products: [part()], total: 2 }))
        .mockResolvedValueOnce(result);
      await expect(publishedProducts(request, new AbortController().signal)).rejects.toThrow();
    }
  });
  it('accepts pasted Excel columns, resolves codes exactly and sums duplicates', () => {
    const { rows, invalid } = parseRows('tp75\t2\r\n0540000000075;2\n\nDAX-36T,1\nTP-00075\t3');
    expect(invalid).toEqual([]);
    expect(resolveRows(rows, [part()], false)).toEqual({
      entries: [{ product: part(), input: '8' }],
      unknown: [],
    });
    const { unknown } = resolveRows(
      [{ code: 'TP-00075', quantity: 1 }],
      [part('1'), part('2')],
      false
    );
    expect(unknown).toEqual(['TP-00075']);
    expect(parseRows('SKU\tAantal\nA\t2.5\nA\t1,5\n\t1\nA\t0\nA\t\nA\t-1\nA\t1e2').invalid).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8]
    );
  });
  it('uses exact ERP IDs or portal IDs and today’s price for repeat orders', () => {
    const product = { ...part(), item_code: 'ERP-XYZ', price: 13.21 };
    const source = [
      { code: 'a', quantity: 1 },
      { code: 'ERP-XYZ', quantity: 2 },
      { code: 'DAX-36T', quantity: 1 },
    ];
    expect(resolveRows(source, [product], true)).toEqual({
      entries: [{ product, input: '3' }],
      unknown: ['DAX-36T'],
    });
    const earlier = {
      id: 'old',
      created_at: '2026-10-10',
      status: 'paid',
      order_status: 'confirmed',
    };
    expect(canReorder(earlier)).toBe(true);
    expect(canReorder({ ...earlier, status: 'void' })).toBe(false);
    expect(canReorder({ ...earlier, status: 'refunded' })).toBe(false);
    expect(canReorder({ ...earlier, order_status: 'cancelled' })).toBe(false);
  });
});
describe('selecting many products', () => {
  it('does not partially change the cart for unavailable, invalid or excessive quantities', () => {
    const cart = useCartStore();
    const first = { product: part(), input: '3' };
    for (const row of [
      { product: part('b', 0), input: '1' },
      { product: { ...part('b'), coming_soon: 1 as const }, input: '1' },
      { product: { ...part('b'), min_order_quantity: 3 }, input: '2' },
      { product: { ...part('b'), max_order_quantity: 3 }, input: '4' },
      ...['', '1e2', '-2', '0', '1.2', '9'].map((input) => ({ product: part('b'), input })),
    ]) {
      expect(cart.addSelection([first, row])).toBe(false);
      expect(cart.item_count).toBe(0);
    }
    expect(cart.addSelection([first, first])).toBe(false);
  });
  it('sums with existing units, validates the final quantity and expires undo after a cart change', async () => {
    const cart = useCartStore();
    const draft = useQuickOrder();
    const product = { ...part(), min_order_quantity: 3, max_order_quantity: 6 };
    expect(cart.addSelection([{ product, input: '5' }])).toBe(true);
    draft.edit(product, '2');
    draft.edit(part('b'), '3');
    expect(draft.mistakes.value).toHaveLength(1);
    draft.add();
    expect(cart.item_count).toBe(5);
    draft.edit(product, '1');
    expect(draft.amount.value).toBe(31.6);
    draft.add();
    expect(cart.getItemQuantity('a')).toBe(6);
    expect(cart.getItemQuantity('b')).toBe(3);
    draft.restore();
    expect(cart.item_count).toBe(5);
    expect(draft.entries.value).toHaveLength(2);
    draft.add();
    await cart.updateQuantity('a', 4);
    await nextTick();
    draft.restore();
    expect(cart.item_count).toBe(7);
  });
  it('uses unique product count including the current cart, independent of piece count', () => {
    const draft = useQuickOrder();
    const cart = useCartStore();
    for (let i = 0; i < 100; i++) draft.edit(part(String(i)), '2');
    expect(draft.tooMany.value).toBe(false);
    draft.add();
    expect(cart.item_count).toBe(200);
    draft.edit(part('extra'), '1');
    draft.edit(part('0'), '1');
    expect(draft.tooMany.value).toBe(true);
    draft.add();
    expect(cart.item_count).toBe(200);
    draft.edit(part('extra'), '');
    draft.add();
    expect(cart.items).toHaveLength(100);
    expect(cart.item_count).toBe(201);
  });
});
