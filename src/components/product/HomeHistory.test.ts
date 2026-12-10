import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { mountWithPlugins } from '@/tests/helpers';
import { useCartStore } from '@/stores/cart';
import HomeHistory from './HomeHistory.vue';
import {
  clearViewed,
  homeRequests,
  orderedProducts,
  recentlyViewed,
  rememberView,
} from './history';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    user: { id: 'user', stripe_customer_id: 'test-customer' },
    authenticatedFetch: request,
  }),
}));

const store = new Map<string, string>();
beforeEach(() => {
  vi.mocked(localStorage.getItem).mockImplementation((key) => store.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
    store.set(key, value);
  });
  vi.mocked(localStorage.removeItem).mockImplementation((key) => {
    store.delete(key);
  });
});

afterEach(() => {
  request.mockReset();
  store.clear();
});

function line(id: string, quantity = 4) {
  return { product_id: id, product_name: 'Old ' + id, quantity, unit_price: 50 };
}
function order(...items: ReturnType<typeof line>[]) {
  return { order_status: 'confirmed', status: 'paid', created_at: '2026-12-03', items };
}
function product(id: string, stock = 12) {
  return {
    id,
    name: 'New ' + id,
    price: 8.95,
    in_stock: stock ? 1 : 0,
    inventory: { stock },
    min_order_quantity: 1,
  };
}
function mountHomeHistory() {
  return mountWithPlugins(HomeHistory, { locale: 'nl', props: { account: 'user' } });
}

describe('Recent products on the customer homepage', () => {
  it('keeps four unique IDs, newest first, and clears only the selected account', () => {
    rememberView('other', 'external');
    for (const id of ['a', 'b', 'c', 'd', 'e', 'b']) rememberView('user', id);
    expect(recentlyViewed('user')).toEqual(['b', 'e', 'd', 'c']);
    clearViewed('user');
    expect(recentlyViewed('user')).toEqual([]);
    expect(recentlyViewed('other')).toEqual(['external']);
  });
  it('ignores blocked storage, corrupt data and invalid routes', () => {
    vi.mocked(localStorage.getItem)
      .mockReturnValueOnce('broken')
      .mockReturnValueOnce('[null,4,"","..","a/b","valid","valid"]');
    expect(recentlyViewed('user')).toEqual([]);
    expect(recentlyViewed('user')).toEqual(['valid']);
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => {
      throw new Error('quota');
    });
    expect(() => rememberView('user', 'item')).not.toThrow();
    expect(recentlyViewed('user')).toEqual([]);
  });
  it('keeps recent views available when invoices fail, supports retries and clearing', async () => {
    rememberView('user', 'a');
    request
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json(product('a')))
      .mockResolvedValueOnce(Response.json({ invoices: [] }));
    const page = mountHomeHistory();
    await flushPromises();
    expect(page.text()).toContain('New a');
    expect(page.text()).toContain('Je eerdere bestellingen');
    await page.get('[aria-labelledby="home-reorder"] button').trigger('click');
    await flushPromises();
    expect(page.find('#home-reorder').exists()).toBe(false);
    await page.get('[aria-labelledby="home-viewed"] button').trigger('click');
    expect(recentlyViewed('user')).toEqual([]);
    expect(page.find('#home-viewed').exists()).toBe(false);
    page.unmount();
  });
});

describe('Buy again from customer history', () => {
  it('skips cancelled, pending, void and fully refunded purchases, and keeps the last quantity', () => {
    const orders = [
      { ...order(line('unpaid')), order_status: 'pending', status: 'open' },
      { ...order(line('cancelled')), order_status: 'cancelled' },
      { ...order(line('void')), status: 'void' },
      { ...order(line('returned')), status: 'refunded', order_status: 'shipped' },
      order(line('a', 6), line('b', 0), line('')),
      { ...order(line('a'), line('c')), order_status: 'shipped', status: 'partially_refunded' },
    ];
    expect(orderedProducts(orders).map((l) => [l.id, l.quantity])).toEqual([
      ['a', 6],
      ['c', 4],
    ]);
  });
  it('resolves a missing public ID only through an exact and unambiguous ERP item code', async () => {
    const http = homeRequests(request, new AbortController().signal);
    const matching = { ...product('portal'), item_code: 'TP-12' };
    const other = { ...product('other'), item_code: 'TP-121', b2b_sku: 'TP-12' };
    request
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ products: [other, matching] }))
      .mockResolvedValueOnce(Response.json({ products: [other] }))
      .mockResolvedValueOnce(
        Response.json({ products: [matching, { ...matching, id: 'second' }] })
      );
    expect(await http.product('TP-12', true)).toEqual(matching);
    expect(await http.product('TP-12', true)).toBeNull();
    expect(await http.product('TP-12', true)).toBeNull();
    expect(await http.product('TP-12')).toBeNull();
    expect(request).toHaveBeenCalledTimes(4);
  });
  it('uses the current product, caps quantity, and adds only on explicit request', async () => {
    request
      .mockResolvedValueOnce(Response.json({ invoices: [order(line('a', 10), line('b'))] }))
      .mockResolvedValueOnce(Response.json(product('a', 5)))
      .mockResolvedValueOnce(Response.json(product('b', 0)));
    const page = mountHomeHistory();
    await flushPromises();
    const cart = useCartStore();
    const [a, b] = page.findAll('article');
    if (!a || !b) throw new Error('Expected two order lines');
    expect(a.text()).toContain('New a');
    expect(a.text()).toContain('10 stuks besteld');
    expect(a.get('input').element.value).toBe('5');
    expect(b.find('input').exists()).toBe(false);
    expect(b.text()).toContain('Niet op voorraad');
    expect(cart.item_count).toBe(0);
    await a.get('input').setValue('3');
    await a.get('button[aria-label*="New a"].bg-primary-700').trigger('click');
    await flushPromises();
    expect(cart.items).toMatchObject([{ product_id: 'a', price: 8.95, quantity: 3 }]);
    expect(a.get('input').attributes('max')).toBe('2');
    expect(request).toHaveBeenCalledTimes(3);
    page.unmount();
  });
  it('merges aliases, shares lookups with recent products and only fetches more on request', async () => {
    rememberView('user', 'a');
    request.mockImplementation(async (url: string) => {
      if (url.includes('invoices'))
        return Response.json({ invoices: [order(line('a'), line('TP-1'), line('b'), line('c'))] });
      if (url.endsWith('/TP-1')) return new Response(null, { status: 404 });
      if (url.includes('search='))
        return Response.json({ products: [{ ...product('a'), item_code: 'TP-1' }] });
      return Response.json(product(url.split('/').pop()!));
    });
    const page = mountHomeHistory();
    await flushPromises();
    expect(page.findAll('article')).toHaveLength(2);
    expect(request.mock.calls.filter(([url]) => url.endsWith('/a'))).toHaveLength(1);
    expect(page.text()).not.toContain('New c');
    await page.get('[aria-labelledby="home-reorder"] button.portal-link').trigger('click');
    await flushPromises();
    expect(page.findAll('article')).toHaveLength(3);
    expect(page.text()).toContain('New c');
    page.unmount();
  });
  it('never sells a stale or mismatched item, and recovers from a failed stock check', async () => {
    request
      .mockResolvedValueOnce(Response.json({ invoices: [order(line('x'))] }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json(product('wrong')))
      .mockResolvedValueOnce(Response.json(product('x')));
    const page = mountHomeHistory();
    await flushPromises();
    expect(page.text()).toContain('Old x');
    expect(page.text()).not.toContain('50');
    expect(page.find('input').exists()).toBe(false);
    await page.get('button').trigger('click');
    await flushPromises();
    expect(page.find('input').exists()).toBe(false);
    await page.get('button').trigger('click');
    await flushPromises();
    expect(page.text()).toContain('New x');
    expect(page.get('input').element.value).toBe('4');
    page.unmount();
  });
  it('aborts unfinished work on navigation and never starts follow-up lookups', async () => {
    let resolve!: (r: Response) => void;
    request.mockReturnValueOnce(
      new Promise<Response>((done) => {
        resolve = done;
      })
    );
    const page = mountHomeHistory();
    const signal = request.mock.calls[0]?.[1].signal;
    page.unmount();
    resolve(Response.json({ invoices: [order(line('p'))] }));
    await flushPromises();
    expect(signal.aborted).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
