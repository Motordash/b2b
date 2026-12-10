import { flushPromises } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import Orders from '../views/Orders.vue';
import OrdersManagement from '../components/admin/management/OrdersManagement.vue';
import { mountWithPlugins } from './helpers';

const request = vi.hoisted(() => vi.fn());
vi.mock('../stores/auth', () => ({
  useAuthStore: () => ({ isAuthenticated: true, authenticatedFetch: request }),
}));
const invoice = {
  id: 'in_Order',
  order_id: 'b2b-order',
  invoice_number: 'SI-TEST',
  status: 'refunded',
  order_status: 'cancelled',
  total_amount: 20.57,
  subtotal: 17,
  tax: 3.57,
  shipping: 0,
  refunded_cents: 2057,
  paid_at: '2026-12-01',
  created_at: '2026-12-01',
  due_date: '2027-01-01',
  items: [],
  invoice_pdf: '/api/invoices/b2b-order/pdf',
};

afterEach(() => {
  request.mockReset();
});

it.each([
  ['refunded', 2057, 'Volledig terugbetaald', '20,57'],
  ['partially_refunded', 400, 'Gedeeltelijk terugbetaald', '4,00'],
])(
  'shows the native %s amount and original invoice without offering a due date',
  async (status, refunded, label, amount) => {
    request.mockResolvedValue(
      Response.json({ invoices: [{ ...invoice, status, refunded_cents: refunded }] })
    );
    const page = mountWithPlugins(Orders, { locale: 'nl' });
    try {
      await flushPromises();
      expect(page.text()).toContain(label);
      expect(page.text().replace(/\s+/g, ' ')).toContain('Terugbetaald bedrag € ' + amount);
      expect(page.text()).toContain('SI-TEST');
      expect(page.text()).not.toContain('2027');
    } finally {
      page.unmount();
    }
  }
);

it('shows the shipping state alongside the refunded amount and finance review in the admin order', async () => {
  const admin = {
    ...invoice,
    id: invoice.order_id,
    status: 'cancelled',
    stripe_status: 'refunded',
    refund_finance_review: true,
  };
  request.mockImplementation((url: string) => {
    if (url.includes('/stats/summary'))
      return Promise.resolve(Response.json({ data: { overall: {} } }));
    if (url.includes('/invoices?'))
      return Promise.resolve(
        Response.json({
          data: { invoices: [admin], pagination: { page: 1, total: 1, totalPages: 1 } },
        })
      );
    return Promise.resolve(Response.json({ data: { invoice: admin, items: [] } }));
  });
  const page = mountWithPlugins(OrdersManagement, { stubs: { Teleport: true } });
  try {
    await flushPromises();
    await page.get('tbody tr').trigger('click');
    await flushPromises();
    expect(page.text()).toContain('Cancelled');
    expect(page.text()).toContain('Refunded · €20.57');
    expect(page.text()).toContain('Financial review required in ERPNext');
  } finally {
    page.unmount();
  }
});
