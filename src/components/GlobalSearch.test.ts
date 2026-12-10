import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createI18n } from 'vue-i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '@/i18n/messages';
import GlobalSearch from './GlobalSearch.vue';

const fetchProducts = vi.hoisted(() =>
  vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
);
const auth = vi.hoisted(() => ({ isAdmin: false, authenticatedFetch: fetchProducts }));
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }));
vi.mock('@/stores/categories', () => ({
  useCategoryStore: () => ({
    hasCategories: true,
    categories: [
      { id: 'active', name: 'Motorblokken', is_active: 1 },
      { id: 'old', name: 'Motoronderdelen', is_active: 0 },
    ],
  }),
}));

async function render(path = '/') {
  const component = { template: '<div />' };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component },
      { path: '/products', name: 'Products', component },
      { path: '/products/category/:categoryId', name: 'CategoryProducts', component },
      { path: '/products/:id', name: 'ProductDetail', component },
      { path: '/orders', name: 'Orders', component },
      { path: '/profile', component },
      { path: '/categories', component },
      { path: '/admin', name: 'Admin', component },
    ],
  });
  await router.push(path);
  const page = mount(GlobalSearch, {
    attachTo: document.body,
    global: {
      plugins: [router, createI18n({ locale: 'nl', legacy: false, messages })],
      stubs: { RouterLink: false },
    },
  });
  const field = page.get('input');
  await field.trigger('focus');
  return { page, field, router };
}

afterEach(() => {
  fetchProducts.mockReset();
  auth.isAdmin = false;
});

describe('portal search', () => {
  it('offers only active categories and permitted shortcuts, and supports history searches', async () => {
    const { page, field, router } = await render();
    try {
      expect(page.find('a[href="/admin"]').exists()).toBe(false);
      await field.setValue('Motor');
      expect(page.find('a[href="/products/category/active"]').exists()).toBe(true);
      expect(page.find('a[href="/products/category/old"]').exists()).toBe(false);
      await page.get('a[href="/orders?search=Motor"]').trigger('click');
      await flushPromises();
      expect(router.currentRoute.value.fullPath).toBe('/orders?search=Motor');
      expect(page.find('[role="listbox"]').exists()).toBe(false);
    } finally {
      page.unmount();
    }
  });

  it('keeps display preferences but drops previous filters and page on a global search', async () => {
    const { page, field, router } = await render(
      '/products/category/active?page=4&size=24&in_stock=true&view=list'
    );
    try {
      await field.setValue('  foo & bar/3  ');
      await page.get('form').trigger('submit');
      await flushPromises();
      expect(router.currentRoute.value.path).toBe('/products');
      expect(router.currentRoute.value.query).toEqual({
        search: 'foo & bar/3',
        size: '24',
        view: 'list',
      });
      await page.get('button[aria-label="Zoekveld wissen"]').trigger('click');
      await flushPromises();
      expect(router.currentRoute.value.query).toEqual({ size: '24', view: 'list' });
    } finally {
      page.unmount();
    }
  });

  it('discards superseded requests and opens the highlighted product with the keyboard', async () => {
    let complete!: (response: Response) => void;
    fetchProducts
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            complete = resolve;
          })
      )
      .mockResolvedValueOnce(Response.json({ products: [{ id: 'ok', name: 'Nieuw artikel' }] }));
    const { page, field, router } = await render();
    try {
      await field.setValue('oud');
      await vi.waitFor(() => expect(fetchProducts).toHaveBeenCalledTimes(1));
      await field.setValue('nieuw');
      expect(fetchProducts.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
      await vi.waitFor(() => expect(page.text()).toContain('Nieuw artikel'));
      complete(Response.json({ products: [{ id: 'old', name: 'Onjuist artikel' }] }));
      await flushPromises();
      expect(page.text()).not.toContain('Onjuist artikel');
      await field.trigger('keydown', { key: 'ArrowDown' });
      expect(field.attributes('aria-activedescendant')).toBe('suggestion-0');
      await page.get('form').trigger('submit');
      await flushPromises();
      expect(router.currentRoute.value.path).toBe('/products/ok');
    } finally {
      page.unmount();
    }
  });

  it('keeps the first arrow selection when reopening suggestions after Escape', async () => {
    const { page, field } = await render();
    try {
      await field.trigger('keydown', { key: 'Escape' });
      expect(field.attributes('aria-expanded')).toBe('false');
      await field.trigger('keydown', { key: 'ArrowDown' });
      expect(field.attributes('aria-expanded')).toBe('true');
      expect(field.attributes('aria-activedescendant')).toBe('suggestion-0');
      expect(page.get('#suggestion-0').attributes('aria-selected')).toBe('true');
    } finally {
      page.unmount();
    }
  });

  it('lets administrators find a specific tab even if product suggestions fail', async () => {
    auth.isAdmin = true;
    fetchProducts.mockResolvedValue(Response.json({}, { status: 503 }));
    const { page, field, router } = await render();
    try {
      await field.setValue('voorraad');
      await vi.waitFor(() => expect(page.text()).toContain('tijdelijk niet beschikbaar'));
      await page.get('a[href="/admin?tab=stock"]').trigger('click');
      await flushPromises();
      expect(router.currentRoute.value.fullPath).toBe('/admin?tab=stock');
    } finally {
      page.unmount();
    }
  });
});
