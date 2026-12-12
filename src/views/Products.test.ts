import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { createPinia } from 'pinia';
import { messages } from '../i18n/messages';
import Products from './Products.vue';

const request = vi.hoisted(() => vi.fn<(url: string, init: RequestInit) => Promise<Response>>());
vi.mock('../stores/auth', () => ({ useAuthStore: () => ({ authenticatedFetch: request }) }));
vi.mock('../stores/categories', () => ({
  useCategoryStore: () => ({
    categories: [{ id: 'suspension-1', name: 'Suspension', is_active: 1 }],
    hasCategories: true,
  }),
}));

function page(name: string, total = 28) {
  return new Response(
    JSON.stringify({
      total,
      products: [{ id: name, name, price: 4.5, in_stock: 1, inventory: { stock: 5 } }],
    })
  );
}

async function openCatalogue(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/products', name: 'Products', component: Products },
      { path: '/products/category/:categoryId', name: 'CategoryProducts', component: Products },
      {
        path: '/products/:id',
        name: 'ProductDetail',
        component: { template: '<div>Detail</div>' },
      },
    ],
  });
  await router.push(path);
  const wrapper = mount(
    {
      components: { RouterView },
      template:
        '<RouterView v-slot="{ Component }"><KeepAlive include="Products"><component :is="Component" /></KeepAlive></RouterView>',
    },
    {
      global: {
        plugins: [createPinia(), router, createI18n({ legacy: false, locale: 'en', messages })],
        stubs: {
          RouterView: false,
          ProductCard: { props: ['product'], template: '<article>{{ product.name }}</article>' },
        },
      },
    }
  );
  await flushPromises();
  return { router, wrapper };
}

beforeEach(() => {
  request.mockReset();
});

describe('catalogue results', () => {
  it('discards a late response from a previous search, even if the transport ignores cancellation', async () => {
    let resolveFirst!: (response: Response) => void;
    request
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce(page('Current'));
    const { router, wrapper } = await openCatalogue('/products?search=old');
    await router.push('/products?search=new');
    await flushPromises();
    expect(request.mock.calls[0]?.[1].signal?.aborted).toBe(true);
    resolveFirst(page('Old'));
    await flushPromises();
    expect(wrapper.get('article .details a').text()).toBe('Current');
    wrapper.unmount();
  });

  it('uses the category ID and restarts on page 1 when a filter changes', async () => {
    request.mockImplementation(async () => page('Cable'));
    const { router, wrapper } = await openCatalogue('/products?page=2&search=cable&view=list');
    expect(request.mock.calls[0]?.[0]).toContain('offset=12');
    await wrapper.get('#catalog-controls select').setValue('suspension-1');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/products/category/suspension-1');
    expect(router.currentRoute.value.query).toMatchObject({ search: 'cable', view: 'list' });
    expect(router.currentRoute.value.query.page).toBeUndefined();
    expect(request.mock.calls[1]?.[0]).toContain('offset=0&category_id=suspension-1');
    await wrapper.get('#catalog-controls input').setValue(true);
    await flushPromises();
    expect(request.mock.calls[2]?.[0]).toContain('in_stock=true');
    await router.push('/products/item');
    await flushPromises();
    expect(request).toHaveBeenCalledTimes(3);
    wrapper.unmount();
  });

  it('repairs a stale page URL and recovers from a temporary API error', async () => {
    request
      .mockResolvedValueOnce(page('Out of range', 13))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(page('Cable', 13));
    const { router, wrapper } = await openCatalogue('/products?page=7');
    await flushPromises();
    expect(router.currentRoute.value.query.page).toBe('2');
    expect(request.mock.calls[1]?.[0]).toContain('offset=12');
    expect(wrapper.find('article').exists()).toBe(false);
    await wrapper.get('[role="alert"] button').trigger('click');
    await flushPromises();
    expect(wrapper.get('article .details a').text()).toBe('Cable');
    wrapper.unmount();
  });

  it('keeps entered quantities across pages and corrects an off-page limit before a single add', async () => {
    request.mockImplementation(async (url) =>
      page(url.includes('offset=12') ? 'Cable' : 'Sprocket')
    );
    const { wrapper, router } = await openCatalogue('/products');
    const first = 'article .stepper input';
    await wrapper.get(first).setValue('6');
    await router.push('/products?page=2');
    await flushPromises();
    await wrapper.get(first).setValue('2');
    expect(wrapper.get('.order-tray > button').attributes('disabled')).toBeDefined();
    await wrapper.get('.order-tray button.underline').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('article')).toHaveLength(2);
    expect(wrapper.get('article.invalid').text()).toContain('Sprocket');
    await wrapper.get('article.invalid input').setValue('5');
    await wrapper.get('.order-tray > button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Undo');
    expect(wrapper.findAll('article')).toHaveLength(1);
    expect(wrapper.get('article').text()).toContain('2 in cart');
    wrapper.unmount();
  });
});
