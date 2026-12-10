import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../i18n/messages';
import Orders from '../views/Orders.vue';
import CartItem from '../components/cart/CartItem.vue';
import LoginForm from '../components/auth/LoginForm.vue';
import type { CartItem as CartLine } from '../types';
import { mountWithPlugins } from './helpers';

const request = vi.hoisted(() => vi.fn());
const reset = vi.hoisted(() => vi.fn());
vi.mock('../stores/auth', () => ({
  useAuthStore: () => ({
    isAuthenticated: true,
    authenticatedFetch: request,
    requestPasswordReset: reset,
  }),
}));

function invoice(id: number) {
  return {
    order_id: 'order-' + id,
    id: 'in_' + id,
    invoice_number: 'SI-' + id,
    status: id % 2 ? 'paid' : 'open',
    order_status: 'pending',
    total_amount: 12.1,
    subtotal: 10,
    tax: 2.1,
    shipping: 0,
    created_at: '2026-12-01',
    paid_at: '2026-12-02',
    invoice_url: 'https://example.test/invoice/' + id,
    items: [
      {
        id: 'item-' + id,
        product_name: 'Koppeling ' + id,
        product_sku: 'TP-' + id,
        quantity: 2,
        unit_price: 5,
        total_price: 10,
      },
    ],
  };
}

async function history(count: number, path = '/orders') {
  request.mockResolvedValueOnce(
    Response.json({ invoices: Array.from({ length: count }, (_, index) => invoice(index + 1)) })
  );
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/orders', name: 'Orders', component: Orders }],
  });
  await router.push(path);
  const page = mount(Orders, {
    global: {
      plugins: [createPinia(), createI18n({ legacy: false, locale: 'nl', messages }), router],
    },
  });
  await flushPromises();
  return { page, router };
}

afterEach(() => {
  request.mockReset();
  reset.mockReset();
});

describe('Customer order history', () => {
  it('preserves deep links and reacts to a second global search while already on the page', async () => {
    const { page, router } = await history(24, '/orders?search=TP-22');
    try {
      expect(page.findAll('article')).toHaveLength(1);
      expect(page.get('article').text()).toContain('SI-22');
      await router.push('/orders?search=koppeling+24');
      await flushPromises();
      expect(page.get('article').text()).toContain('SI-24');
      await page.get('input[type=search]').setValue('abc');
      await flushPromises();
      expect(page.text()).toContain('Geen bestellingen gevonden');
      expect(router.currentRoute.value.query.search).toBe('abc');
      expect(request).toHaveBeenCalledTimes(1);
    } finally {
      page.unmount();
    }
  });

  it('starts again at page one when narrowing the results, with the original invoice still accessible', async () => {
    const { page } = await history(24);
    try {
      await page.get('button[aria-label="Pagina 3"]').trigger('click');
      expect(page.get('article').text()).toContain('SI-21');
      await page.get('select').setValue('open');
      expect(page.get('article').text()).toContain('SI-2');
      expect(page.findAll('article')).toHaveLength(10);
      expect(page.get('article a').attributes('href')).toBe('https://example.test/invoice/2');
      await page.get('article button').trigger('click');
      expect(page.get('article').text()).toContain('Koppeling 2');
      expect(page.get('article').text()).toContain('TP-2');
      await page.get('button[aria-label="Volgende pagina"]').trigger('click');
      expect(page.findAll('article')).toHaveLength(2);
      expect(page.get('article button').attributes('aria-expanded')).toBe('false');
    } finally {
      page.unmount();
    }
  });

  it('retries older pages at the same offset and does not duplicate a row after the data shifts', async () => {
    const { page } = await history(50, '/orders?search=TP-51');
    try {
      request.mockResolvedValueOnce(new Response(null, { status: 503 }));
      const olderButton = () =>
        page
          .findAll('button')
          .find((b) => /Oudere bestellingen laden|Opnieuw proberen/.test(b.text()))!;
      await olderButton().trigger('click');
      await flushPromises();
      expect(page.find('[role=alert]').exists()).toBe(true);
      request.mockResolvedValueOnce(
        Response.json({ invoices: [invoice(50), invoice(51)], total: 51 })
      );
      await olderButton().trigger('click');
      await flushPromises();
      expect(request.mock.calls[1]?.[0]).toMatch(/limit=50&offset=50/);
      expect(request.mock.calls[2]?.[0]).toBe(request.mock.calls[1]?.[0]);
      expect(request.mock.calls[2]?.[1].method).toBe('GET');
      expect(page.get('article').text()).toContain('SI-51');
      await page.get('input[type=search]').setValue('TP-50');
      await flushPromises();
      expect(page.findAll('article')).toHaveLength(1);
      expect(page.text()).not.toContain('Oudere bestellingen laden');
    } finally {
      page.unmount();
    }
  });
});

it('restores the accepted cart quantity if the store capped it without changing the item', async () => {
  const item = {
    product_id: 'P',
    product: { name: 'Koppeling', b2b_sku: 'TP-101', min_order_quantity: 1, max_order_quantity: 8 },
    price: 3,
    quantity: 2,
  } as CartLine;
  const row = mountWithPlugins(CartItem, { locale: 'nl', props: { item } });
  try {
    const input = row.get('input');
    await input.setValue('7');
    await flushPromises();
    expect(row.emitted('updateQuantity')?.[0]).toEqual(['P', 7]);
    expect((input.element as HTMLInputElement).value).toBe('2');
    expect(row.text()).toContain('Aantal aangepast naar 2');
    await input.setValue('');
    expect((input.element as HTMLInputElement).value).toBe('2');
    expect(row.emitted('removeItem')).toBeUndefined();
    expect(row.text()).toContain('TP-101');
  } finally {
    row.unmount();
  }
});

it('reveals the password without submitting and keeps credentials intact', async () => {
  const form = mountWithPlugins(LoginForm, { locale: 'nl', props: { loading: false } });
  try {
    await form.get('#login-email').setValue('dealer@example.test');
    await form.get('#login-password').setValue('dummy-local');
    await form.get('button[aria-label="Wachtwoord tonen"]').trigger('click');
    expect(form.get('#login-password').attributes('type')).toBe('text');
    expect(form.emitted('login')).toBeUndefined();
    await form.get('form').trigger('submit');
    expect(form.emitted('login')?.[0]).toEqual([
      { email: 'dealer@example.test', password: 'dummy-local' },
    ]);
    expect(reset).not.toHaveBeenCalled();
  } finally {
    form.unmount();
  }
});
