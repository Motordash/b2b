import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { describe, expect, it, vi } from 'vitest';
import { messages } from '@/i18n/messages';
import { recentlyViewed } from '@/components/product/history';
import ProductDetail from './ProductDetail.vue';
import Home from './Home.vue';

const auth = vi.hoisted(() => ({
  isAdmin: false,
  isCustomer: true,
  isAuthenticated: true,
  isVerified: true,
  user: { id: '', role: '', stripe_customer_id: null as string | null },
  authenticatedFetch: vi.fn<(url: string) => Promise<Response>>(),
}));
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }));
vi.mock('@/stores/categories', () => ({
  useCategoryStore: () => ({ rootCategories: [], categories: [], fetchCategories: vi.fn() }),
}));

describe('Personal storefront for both roles', () => {
  it.each([
    { role: 'admin', orders: true },
    { role: 'customer', orders: true },
    { role: 'admin', orders: false },
    { role: 'customer', orders: false },
  ])(
    'remembers opened products for $role with an order account: $orders',
    async ({ role, orders }) => {
      auth.isAdmin = role === 'admin';
      auth.isCustomer = !auth.isAdmin;
      auth.user = { id: role + '-one', role, stripe_customer_id: orders ? 'own' : null };
      const storage = new Map<string, string>();
      vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
      vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
        storage.set(key, value);
      });
      const product = {
        id: 'part',
        name: 'Indicator',
        price: 10,
        inventory: { stock: 8 },
        in_stock: 1,
      };
      auth.authenticatedFetch.mockReset().mockImplementation(async (url) => {
        if (url.endsWith('/api/products/part')) return Response.json(product);
        if (url.includes('/api/invoices?'))
          return Response.json({
            invoices: [
              {
                status: 'paid',
                order_status: 'confirmed',
                created_at: '2026-12-03',
                items: [{ product_id: product.id, quantity: 3 }],
              },
            ],
          });
        throw new Error('Unexpected storefront request');
      });
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [
          { path: '/', name: 'Home', component: Home },
          { path: '/products/:id', name: 'ProductDetail', component: ProductDetail },
        ],
      });
      await router.push('/products/part');
      const page = mount(RouterView, {
        global: {
          plugins: [createPinia(), createI18n({ legacy: false, locale: 'nl', messages }), router],
          stubs: {
            RouterView: false,
            ProductCarousel: true,
            ImageGallery: true,
            ProductInfoCard: true,
          },
        },
      });
      try {
        await flushPromises();
        expect(recentlyViewed(auth.user.id)).toEqual(['part']);
        expect(recentlyViewed('other')).toEqual([]);
        await router.push('/');
        await flushPromises();
        expect(page.get('[aria-labelledby="home-viewed"]').text()).toContain('Indicator');
        expect(page.find('#home-reorder').exists()).toBe(orders);
        if (orders)
          expect(page.get('[aria-labelledby="home-reorder"] input').element).toHaveProperty(
            'value',
            '3'
          );
        const urls = auth.authenticatedFetch.mock.calls.map(([url]) => new URL(url).pathname);
        expect(urls.filter((url) => url.endsWith('/api/invoices'))).toHaveLength(orders ? 1 : 0);
        expect(urls.some((url) => url.includes('/admin/'))).toBe(false);
      } finally {
        page.unmount();
      }
    }
  );
});
