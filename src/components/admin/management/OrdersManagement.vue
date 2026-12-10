<template>
  <section class="space-y-4" :aria-label="t('management.orders')">
    <div
      v-if="statsError"
      role="alert"
      class="admin-alert flex flex-wrap items-center justify-between gap-2"
    >
      {{ t('management.statsError') }}
      <button class="admin-btn" type="button" @click="loadStats">
        {{ t('categories.tryAgain') }}
      </button>
    </div>
    <dl
      v-else
      class="admin-panel grid grid-cols-2 gap-px overflow-hidden bg-secondary-200! md:grid-cols-4"
    >
      <div v-for="metric in summary" :key="metric.key" class="min-w-0 bg-white px-4 py-3 sm:p-5">
        <dt class="text-sm text-secondary-600">{{ t('management.' + metric.key) }}</dt>
        <dd class="mt-1 text-xl font-semibold tracking-tight text-secondary-900 sm:text-2xl">
          {{ metric.value ?? '—' }}
        </dd>
      </div>
    </dl>
    <div class="admin-panel">
      <AdminToolbar
        v-model="filters.search"
        :maxlength="140"
        :placeholder="t('management.orderSearch')"
        :active="
          Boolean(
            filters.status ||
            filters.date_from ||
            filters.date_to ||
            field !== 'created_at' ||
            direction !== 'desc'
          )
        "
      >
        <label class="admin-label">
          {{ t('management.orderStatus') }}
          <select v-model="filters.status" class="admin-input">
            <option value="">{{ t('management.allStatuses') }}</option>
            <option v-for="state in states" :key="state" :value="state">
              {{ statusLabel(state) }}
            </option>
          </select>
        </label>
        <div class="grid min-w-0 grid-cols-2 gap-3">
          <label class="admin-label"
            >{{ t('management.from')
            }}<input
              v-model="filters.date_from"
              class="admin-input"
              type="date"
              :max="filters.date_to || undefined"
              :aria-invalid="invalidDate"
          /></label>
          <label class="admin-label"
            >{{ t('management.until')
            }}<input
              v-model="filters.date_to"
              class="admin-input"
              type="date"
              :min="filters.date_from || undefined"
              :aria-invalid="invalidDate"
          /></label>
        </div>
        <div class="flex min-w-0 items-end gap-1">
          <label class="admin-label flex-1">
            {{ t('management.sort') }}
            <select v-model="field" class="admin-input">
              <option value="created_at">{{ t('management.date') }}</option>
              <option value="total_amount">{{ t('management.amount') }}</option>
              <option value="status">{{ t('management.orderStatus') }}</option>
              <option value="invoice_number">{{ t('orders.invoice') }}</option>
            </select>
          </label>
          <button
            type="button"
            class="admin-btn"
            :aria-label="directionLabel"
            :title="directionLabel"
            @click="direction = direction === 'desc' ? 'asc' : 'desc'"
          >
            <component
              :is="direction === 'desc' ? BarsArrowDownIcon : BarsArrowUpIcon"
              aria-hidden="true"
              class="size-4"
            />
          </button>
        </div>
        <button v-if="hasFilters" type="button" class="admin-quiet" @click="clearFilters">
          {{ t('management.clear') }}
        </button>
      </AdminToolbar>

      <div ref="results" class="admin-results" tabindex="-1" :aria-busy="loading">
        <Pagination
          v-if="total > pageSize && !failed && !invalidDate"
          compact
          class="admin-page-top"
          :page="page"
          :page-size="pageSize"
          :total="total"
          :busy="loading"
          @change="goToPage"
        />
        <p v-if="invalidDate" role="alert" class="admin-alert m-4">
          {{ t('management.invalidDate') }}
        </p>
        <div
          v-else-if="failed"
          role="alert"
          class="admin-alert m-4 flex flex-wrap items-center justify-between gap-2"
        >
          {{ t('orders.error') }}
          <button class="admin-btn" type="button" @click="refresh">
            {{ t('categories.tryAgain') }}
          </button>
        </div>
        <p v-else-if="loading" class="admin-message" role="status">
          {{ t('common.actions.loading') }}
        </p>
        <p v-else-if="!invoices.length" class="admin-message" role="status">
          {{ t('management.noOrders') }}
        </p>
        <table v-else class="admin-table" :aria-label="t('management.orders')">
          <thead>
            <tr>
              <th scope="col">{{ t('management.order') }}</th>
              <th scope="col">{{ t('management.customer') }}</th>
              <th scope="col">{{ t('management.date') }}</th>
              <th scope="col">{{ t('management.orderStatus') }}</th>
              <th scope="col">{{ t('management.payment') }}</th>
              <th scope="col" class="text-right">{{ t('management.amount') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="invoice in invoices"
              :key="invoice.id"
              class="cursor-pointer"
              @click="openInvoice(invoice)"
            >
              <th scope="row" class="admin-wide text-left lg:min-w-44">
                <button
                  type="button"
                  class="inline-flex items-center gap-2 text-left font-semibold text-primary-700 hover:underline"
                  @click.stop="openInvoice(invoice)"
                >
                  {{ invoice.invoice_number || invoice.id
                  }}<ChevronRightIcon class="size-4 shrink-0 text-primary-400" aria-hidden="true" />
                </button>
              </th>
              <td class="admin-wide">
                <div class="font-medium text-secondary-900">
                  {{ invoice.customer_company || invoice.customer_email }}
                </div>
                <div v-if="invoice.customer_company" class="mt-0.5 text-xs text-secondary-500">
                  {{ invoice.customer_email }}
                </div>
              </td>
              <td class="whitespace-nowrap max-md:order-3" :data-label="t('management.date')">
                {{ formatDate(invoice.created_at) }}
              </td>
              <td :data-label="t('management.orderStatus')">
                <span class="admin-badge" :class="statusClass(invoice.status)">{{
                  statusLabel(invoice.status)
                }}</span>
              </td>
              <td :data-label="t('management.payment')">
                <span class="admin-badge" :class="statusClass(invoice.stripe_status)">{{
                  statusLabel(invoice.stripe_status)
                }}</span>
              </td>
              <td
                class="text-right font-semibold whitespace-nowrap text-secondary-900 max-md:order-4"
                :data-label="t('management.amount')"
              >
                {{ currency(invoice.total_amount) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pagination
        v-if="!failed && !invalidDate"
        class="admin-pagination"
        :page="page"
        :page-size="pageSize"
        :total="total"
        :page-sizes="pageSizes"
        :busy="loading"
        @change="goToPage"
        @size-change="resize"
      />
    </div>

    <AdminDialog
      v-if="selectedInvoice"
      drawer
      :title="selectedInvoice.invoice_number || t('management.orderDetails')"
      @close="closeModal"
    >
      <div class="space-y-5 text-sm">
        <div class="flex flex-wrap gap-4">
          <div>
            <p class="mb-1 text-xs font-medium text-secondary-600">
              {{ t('management.orderStatus') }}
            </p>
            <span class="admin-badge" :class="statusClass(selectedInvoice.status)">{{
              statusLabel(selectedInvoice.status)
            }}</span>
          </div>
          <div>
            <p class="mb-1 text-xs font-medium text-secondary-600">{{ t('management.payment') }}</p>
            <span class="admin-badge" :class="statusClass(selectedInvoice.stripe_status)">{{
              statusLabel(selectedInvoice.stripe_status)
            }}</span>
          </div>
        </div>
        <div
          v-if="detailsFailed"
          class="admin-alert flex flex-wrap items-center justify-between gap-2"
          role="alert"
        >
          {{ t('management.detailsError') }}
          <button type="button" class="admin-btn" @click="loadDetails">
            {{ t('categories.tryAgain') }}
          </button>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <section>
            <h3 class="mb-1 font-semibold">{{ t('management.customer') }}</h3>
            <p>{{ selectedInvoice.customer_company }}</p>
            <p>
              {{ selectedInvoice.customer_first_name }} {{ selectedInvoice.customer_last_name }}
            </p>
            <p class="text-secondary-600">{{ selectedInvoice.customer_email }}</p>
          </section>
          <section v-if="selectedInvoice.shipping_address_street">
            <h3 class="mb-1 font-semibold">{{ t('orders.shippingAddress') }}</h3>
            <p>{{ selectedInvoice.shipping_address_contact }}</p>
            <p>{{ selectedInvoice.shipping_address_company }}</p>
            <p>{{ selectedInvoice.shipping_address_street }}</p>
            <p>
              {{ selectedInvoice.shipping_address_zip_code }}
              {{ selectedInvoice.shipping_address_city }}
              {{ selectedInvoice.shipping_address_country }}
            </p>
          </section>
        </div>
        <dl class="grid grid-cols-2 gap-3 rounded-lg bg-secondary-50 p-3">
          <div>
            <dt class="text-xs text-secondary-600">{{ t('orders.orderPlacedOn') }}</dt>
            <dd>{{ formatDate(selectedInvoice.created_at) }}</dd>
          </div>
          <div v-if="selectedInvoice.due_date">
            <dt class="text-xs text-secondary-600">{{ t('orders.dueOn') }}</dt>
            <dd>{{ formatDate(selectedInvoice.due_date) }}</dd>
          </div>
          <div v-if="selectedInvoice.paid_at">
            <dt class="text-xs text-secondary-600">{{ t('orders.paidOn') }}</dt>
            <dd>{{ formatDate(selectedInvoice.paid_at) }}</dd>
          </div>
          <div
            v-if="selectedInvoice.refunded_cents || selectedInvoice.refund_finance_review"
            class="col-span-2"
          >
            <dt class="text-xs text-secondary-600">{{ t('orders.refundedAmount') }}</dt>
            <dd v-if="selectedInvoice.refunded_cents">
              {{ statusLabel(selectedInvoice.stripe_status) }} ·
              {{ currency(selectedInvoice.refunded_cents / 100) }}
            </dd>
            <dd v-if="selectedInvoice.refund_finance_review" class="font-medium text-warning-800">
              {{ t('management.financialReview') }}
            </dd>
          </div>
          <div v-if="selectedInvoice.stripe_invoice_id" class="col-span-2">
            <dt class="text-xs text-secondary-600">Stripe</dt>
            <dd class="font-mono text-xs">{{ selectedInvoice.stripe_invoice_id }}</dd>
          </div>
        </dl>
        <section>
          <h3 class="font-semibold">{{ t('orders.items') }}</h3>
          <p v-if="loadingDetails" role="status" class="admin-message">
            {{ t('common.actions.loading') }}
          </p>
          <ul v-else-if="selectedInvoice.items?.length" class="divide-y divide-secondary-100">
            <li
              v-for="item in selectedInvoice.items"
              :key="item.id"
              class="flex items-start justify-between gap-3 py-3"
            >
              <div class="min-w-0">
                <p class="font-medium">{{ item.product_name || item.product_id }}</p>
                <p class="mt-0.5 text-xs text-secondary-600">
                  <span v-if="item.b2b_sku || item.product_sku"
                    >{{ item.b2b_sku || item.product_sku }} ·
                  </span>
                  {{ item.quantity }} × {{ currency(item.unit_price) }}
                  <span v-if="item.delivered_qty != null && selectedInvoice.stripe_status === 'paid'" class="block">
                    {{ t('management.delivered') }} {{ item.delivered_qty }} / {{ item.quantity }}
                  </span>
                </p>
              </div>
              <span class="font-medium whitespace-nowrap">{{ currency(item.total_price) }}</span>
            </li>
          </ul>
          <p v-else-if="!detailsFailed" class="admin-message">{{ t('management.noItems') }}</p>
        </section>
        <section v-if="selectedInvoice.sendcloud" class="rounded-lg bg-secondary-50 p-3 text-sm">
          <p class="font-medium">Sendcloud {{ selectedInvoice.sendcloud.option || '' }}</p>
          <p :class="{ 'text-warning-800': selectedInvoice.sendcloud.review }">{{ selectedInvoice.sendcloud.status }}</p>
          <p>{{ selectedInvoice.sendcloud.parcels_g.map(g => (g / 1000).toLocaleString() + ' kg').join(' + ') }}</p>
        </section>
        <dl class="space-y-2 border-t border-secondary-200 pt-3">
          <div class="flex justify-between">
            <dt>{{ t('orders.subtotal') }}</dt>
            <dd>{{ currency(selectedInvoice.subtotal) }}</dd>
          </div>
          <div v-if="selectedInvoice.shipping > 0" class="flex justify-between">
            <dt>{{ t('orders.shipping') }}</dt>
            <dd>{{ currency(selectedInvoice.shipping) }}</dd>
          </div>
          <div v-if="selectedInvoice.tax > 0" class="flex justify-between">
            <dt>{{ t('orders.tax') }}</dt>
            <dd>{{ currency(selectedInvoice.tax) }}</dd>
          </div>
          <div
            class="flex justify-between border-t border-secondary-200 pt-3 text-base font-semibold"
          >
            <dt>{{ t('orders.total') }}</dt>
            <dd>{{ currency(selectedInvoice.total_amount) }}</dd>
          </div>
        </dl>
      </div>
      <template #actions>
        <a
          v-if="selectedInvoice.invoice_url"
          :href="selectedInvoice.invoice_url"
          class="admin-btn"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{
            t(
              selectedInvoice.stripe_status === 'open'
                ? 'orders.paymentRequest'
                : 'orders.viewInvoice'
            )
          }}
        </a>
        <a
          v-if="selectedInvoice.invoice_pdf"
          :href="selectedInvoice.invoice_pdf"
          target="_blank"
          rel="noopener noreferrer"
          class="admin-btn"
          @click="downloadInvoice($event, selectedInvoice.invoice_pdf)"
        >
          <ArrowDownTrayIcon class="size-4" aria-hidden="true" />{{
            t(
              selectedInvoice.invoice_pdf.startsWith('/admin/invoices/')
                ? 'orders.salesInvoicePdf'
                : 'orders.downloadPdf'
            )
          }}
        </a>
        <button type="button" class="admin-quiet" @click="closeModal">
          {{ t('common.actions.close') }}
        </button>
      </template>
    </AdminDialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePriceFormatter } from '../../../utils/price';
import {
  BarsArrowDownIcon,
  BarsArrowUpIcon,
  ChevronRightIcon,
  ArrowDownTrayIcon,
} from '@heroicons/vue/24/outline';
import type { OrderStatus } from '@b2b/types';
import { downloadInvoice } from '../../../utils/invoice-download';
import { useAuthStore } from '../../../stores/auth';
import AdminDialog from '../AdminDialog.vue';
import AdminToolbar from '../AdminToolbar.vue';
import Pagination from '../../Pagination.vue';
import { pageSizes, useListRequest, useResultsFocus } from '../listing';

interface Invoice {
  id: string;
  invoice_number: string | null;
  stripe_invoice_id: string | null;
  user_id: string;
  customer_email: string;
  customer_company: string | null;
  customer_first_name: string | null;
  customer_last_name: string | null;
  status: string;
  stripe_status: string;
  refunded_cents?: number;
  refund_finance_review?: boolean;
  sendcloud?: { status: string; review: boolean; option: string | null; parcels_g: number[] } | null;
  subtotal: number;
  tax: number;
  shipping: number;
  total_amount: number;
  order_date: string;
  created_at: string;
  updated_at: string;
  paid_at: string | null;
  due_date: string | null;
  invoice_url: string | null;
  invoice_pdf: string | null;
  shipping_address_company: string | null;
  shipping_address_contact: string | null;
  shipping_address_street: string | null;
  shipping_address_zip_code?: string;
  shipping_address_city: string | null;
  shipping_address_country: string | null;
  items?: InvoiceItem[];
}

interface InvoiceItem {
  id: string;
  product_id: string;
  product_name: string | null;
  product_sku?: string;
  b2b_sku: string | null;
  quantity: number;
  delivered_qty?: number;
  unit_price: number;
  total_price: number;
}

interface StatsData {
  overall: {
    total_invoices: number;
    pending_count: number;
    confirmed_count: number;
    processing_count: number;
    shipped_count: number;
    delivered_count: number;
    cancelled_count: number;
    total_revenue: number;
    average_order_value: number;
  };
  recent: {
    recent_count: number;
    recent_revenue: number;
  };
}

const auth = useAuthStore();
const { t, te, locale } = useI18n();
const endpoint =
  (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(/\/$/, '') +
  '/admin/invoices';
const invoices = ref<Invoice[]>([]);
const selectedInvoice = ref<Invoice | null>(null);
const stats = ref<StatsData | null>(null);
const states: OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refunded',
];
const filters = ref({ search: '', status: '', date_from: '', date_to: '' });
const field = ref('created_at');
const direction = ref('desc');
const directionLabel = computed(() =>
  t(direction.value === 'desc' ? 'management.ascending' : 'management.descending')
);
const page = ref(1);
const pageSize = ref(25);
const total = ref(0);
const hasFilters = computed(
  () =>
    Object.values(filters.value).some(Boolean) ||
    field.value !== 'created_at' ||
    direction.value !== 'desc'
);
const invalidDate = computed(
  () =>
    !!filters.value.date_from &&
    !!filters.value.date_to &&
    filters.value.date_to < filters.value.date_from
);
const { focusResults } = useResultsFocus();

const { loading, failed, refresh, schedule } = useListRequest(async (signal) => {
  if (invalidDate.value) return;
  const params = new URLSearchParams({
    page: String(page.value),
    limit: String(pageSize.value),
    sort: field.value,
    order: direction.value,
  });
  const { search, status, date_from, date_to } = filters.value;
  if (search.trim()) params.set('search', search.trim());
  if (status) params.set('status', status);
  if (date_from) params.set('date_from', date_from);
  // The API compares timestamps with <=, so a bare end date excludes that day.
  if (date_to) params.set('date_to', date_to + 'T23:59:59.999999');
  const response = await auth.authenticatedFetch(endpoint + '?' + params, { signal });
  if (!response.ok) throw new Error();
  const { data } = await response.json();
  if (signal.aborted) return;
  if (
    !Array.isArray(data?.invoices) ||
    !Number.isSafeInteger(data.pagination?.total) ||
    data.pagination.total < 0
  )
    throw new Error();
  invoices.value = data.invoices;
  total.value = data.pagination.total;
  const last = Math.max(1, Math.ceil(total.value / pageSize.value));
  if (page.value > last) {
    page.value = last;
    await refresh();
  }
});

const { failed: statsError, refresh: loadStats } = useListRequest(async (signal) => {
  const response = await auth.authenticatedFetch(endpoint + '/stats/summary', { signal });
  if (!response.ok) throw new Error();
  const { data } = await response.json();
  if (!data?.overall) throw new Error();
  if (!signal.aborted) stats.value = data;
});

const summary = computed(() => {
  const counts = stats.value?.overall;
  return [
    { key: 'allOrders', value: counts?.total_invoices },
    { key: 'pending', value: counts?.pending_count },
    { key: 'confirmed', value: counts?.confirmed_count },
    { key: 'totalValue', value: counts && currency(counts.total_revenue) },
  ];
});

const {
  loading: loadingDetails,
  failed: detailsFailed,
  refresh: loadDetails,
  cancel: cancelDetails,
} = useListRequest(async (signal) => {
  const id = selectedInvoice.value?.id;
  if (!id) return;
  const response = await auth.authenticatedFetch(endpoint + '/' + encodeURIComponent(id), {
    signal,
  });
  if (!response.ok) throw new Error();
  const { data } = await response.json();
  if (!data?.invoice || !Array.isArray(data.items)) throw new Error();
  if (!signal.aborted && selectedInvoice.value?.id === id)
    selectedInvoice.value = { ...data.invoice, items: data.items };
});

function openInvoice(invoice: Invoice) {
  selectedInvoice.value = { ...invoice };
  void loadDetails();
}

function closeModal() {
  cancelDetails();
  selectedInvoice.value = null;
}

function clearFilters() {
  field.value = 'created_at';
  direction.value = 'desc';
  filters.value = { search: '', status: '', date_from: '', date_to: '' };
}

watch(
  [
    () => filters.value.search,
    () => filters.value.status,
    () => filters.value.date_from,
    () => filters.value.date_to,
    field,
    direction,
  ],
  ([search], [previousSearch]) => {
    page.value = 1;
    if (search && search !== previousSearch) schedule();
    else void refresh();
  }
);

async function goToPage(number: number) {
  page.value = number;
  await refresh();
  if (!loading.value) await focusResults();
}

function resize(size: number) {
  pageSize.value = size;
  void goToPage(1);
}

const formatPrice = usePriceFormatter();
function currency(value: number) {
  return Number.isFinite(value) ? formatPrice(value) : '—';
}
function formatDate(value: string) {
  return value
    ? new Date(value).toLocaleDateString(locale.value, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';
}

function statusLabel(status: string) {
  if (!status) return '—';
  if (te('management.' + status)) return t('management.' + status);
  if (te('orders.status.' + status)) return t('orders.status.' + status);
  return status.replace(/_/g, ' ');
}

function statusClass(status: string) {
  switch (status) {
    case 'paid':
    case 'confirmed':
    case 'delivered':
      return 'bg-success-50 text-success-700';
    case 'pending':
    case 'open':
    case 'partially_refunded':
      return 'bg-warning-50 text-warning-800';
    case 'void':
    case 'uncollectible':
    case 'cancelled':
      return 'bg-danger-50 text-danger-700';
    case 'shipped':
    case 'processing':
      return 'bg-primary-100 text-primary-700';
    default:
      return 'bg-secondary-100 text-secondary-600';
  }
}

onMounted(() => {
  void refresh();
  void loadStats();
});
</script>
