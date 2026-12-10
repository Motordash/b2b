<template>
  <div ref="top" class="mx-auto max-w-6xl scroll-mt-36">
    <header class="mb-6 flex items-start justify-between gap-2 sm:items-center">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-secondary-900">
          {{ $t('orders.title') }}
        </h1>
        <p class="mt-1.5 text-sm text-secondary-600">{{ $t('orders.subtitle') }}</p>
      </div>
      <button
        class="inline-flex min-h-10 items-center gap-2 rounded-lg border border-secondary-300 bg-white px-3 py-2 text-sm font-medium text-primary-700 hover:bg-primary-50 disabled:opacity-60"
        :disabled="busy"
        @click="refreshOrders"
      >
        <ArrowPathIcon
          aria-hidden="true"
          class="size-4"
          :class="{ 'animate-spin': orderStore.isLoading }"
        />
        <span class="sr-only sm:not-sr-only">{{ $t('orders.refresh') }}</span>
      </button>
    </header>

    <div
      v-if="initialLoad || (orderStore.isLoading && !orders.length)"
      role="status"
      class="rounded-xl border border-secondary-200 bg-white px-4 py-14 text-center text-sm text-secondary-600"
    >
      <ArrowPathIcon aria-hidden="true" class="mx-auto mb-3 size-6 animate-spin text-primary-600" />
      {{ $t('orders.loading') }}
    </div>
    <div
      v-else-if="orderStore.error"
      role="alert"
      class="rounded-xl border border-danger-200 bg-danger-50 p-4 text-sm text-danger-800"
    >
      {{ $t('orders.error') }}
      <button class="ml-2 min-h-9 font-semibold underline" :disabled="busy" @click="refreshOrders">
        {{ $t('portal.retry') }}
      </button>
    </div>
    <div
      v-else-if="!orders.length"
      class="rounded-xl border border-secondary-200 bg-white px-5 py-14 text-center"
    >
      <ClipboardDocumentListIcon aria-hidden="true" class="mx-auto mb-4 size-10 text-primary-400" />
      <h2 class="text-lg font-semibold text-secondary-900">{{ $t('orders.noOrders') }}</h2>
      <p class="mt-2 text-sm text-secondary-600">{{ $t('orders.noOrdersMessage') }}</p>
      <RouterLink
        to="/products"
        class="mt-6 inline-flex min-h-11 items-center rounded-lg bg-primary-700 px-5 py-2 text-sm font-semibold text-white hover:bg-primary-800"
      >
        {{ $t('orders.browseProducts') }}
      </RouterLink>
    </div>

    <section
      v-else
      class="rounded-xl border border-secondary-200 bg-white"
      :aria-label="$t('orders.title')"
      :aria-busy="busy"
    >
      <div class="flex flex-wrap items-center gap-3 border-b border-secondary-200 p-4 sm:px-5">
        <label class="relative min-w-0 flex-[1_1_24rem]">
          <MagnifyingGlassIcon
            aria-hidden="true"
            class="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-secondary-500"
          />
          <input
            ref="searchField"
            v-model="search"
            type="search"
            :placeholder="$t(narrow ? 'accountUi.shortSearch' : 'accountUi.search')"
            :aria-label="$t('accountUi.search')"
            class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white py-2 pr-3 pl-10 text-base placeholder:text-secondary-500 sm:text-sm"
          />
        </label>
        <label class="min-w-0 flex-[1_1_13rem] sm:flex-initial">
          <span class="sr-only">{{ $t('accountUi.status') }}</span>
          <select
            v-model="status"
            class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-sm text-secondary-800"
          >
            <option value="">{{ $t('accountUi.allStatuses') }}</option>
            <option v-for="value in statuses" :key="value" :value="value">
              {{ statusText(value) }}
            </option>
          </select>
        </label>
        <button
          v-if="search || status"
          class="min-h-10 text-sm font-medium text-primary-700 hover:underline"
          @click="clearFilters"
        >
          {{ $t('accountUi.clearFilters') }}
        </button>
      </div>

      <div
        v-if="mayHaveOlder"
        class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-secondary-200 bg-secondary-50 px-4 py-2 text-sm sm:px-5"
      >
        <span v-if="olderFailed" role="alert" class="text-danger-700">{{
          $t('orders.error')
        }}</span>
        <span v-else class="text-secondary-600">{{ $t('accountUi.partial') }}</span>
        <button
          class="min-h-10 font-semibold text-primary-700 hover:underline disabled:opacity-60"
          :disabled="busy"
          @click="loadOlder"
        >
          {{
            $t(loadingOlder ? 'orders.loading' : olderFailed ? 'portal.retry' : 'accountUi.older')
          }}
        </button>
      </div>

      <div v-if="!results.length" role="status" class="px-4 py-14 text-center">
        <MagnifyingGlassIcon aria-hidden="true" class="mx-auto mb-3 size-8 text-primary-400" />
        <h2 class="font-semibold text-secondary-900">{{ $t('accountUi.noMatches') }}</h2>
        <button
          class="mt-2 min-h-10 text-sm font-medium text-primary-700 hover:underline"
          @click="clearFilters"
        >
          {{ $t('accountUi.clearFilters') }}
        </button>
      </div>
      <div v-else class="divide-y divide-secondary-200">
        <article v-for="order in visibleOrders" :key="order.id" class="min-w-0 px-4 py-4 sm:px-5">
          <div
            class="grid items-center gap-x-4 gap-y-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(11rem,auto)]"
          >
            <div class="min-w-0">
              <h2 class="text-base font-semibold text-secondary-900 [overflow-wrap:anywhere]">
                {{ $t('orders.invoice') }}
                {{ order.invoice_number || order.stripe_invoice_id || order.id }}
              </h2>
              <p class="mt-1 text-sm text-secondary-600">
                {{ $t('orders.orderPlacedOn') }} {{ formatDate(order.order_date) }}
              </p>
            </div>
            <span
              class="justify-self-start rounded-full px-2.5 py-1 text-xs font-semibold"
              :class="statusClass(paymentStatus(order))"
            >
              {{ statusText(paymentStatus(order)) }}
            </span>
            <div
              class="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 sm:block sm:text-right"
            >
              <p class="text-lg font-semibold tabular-nums text-secondary-900">
                {{ formatPrice(order.total_amount) }}
              </p>
              <p v-if="order.refunded_cents" class="text-sm text-secondary-700">
                {{ $t('orders.refundedAmount') }} {{ formatPrice(order.refunded_cents / 100) }}
              </p>
              <p v-else-if="order.stripe_status === 'paid'" class="text-sm text-success-700">
                {{ $t('orders.paidOn') }} {{ formatDate(order.paid_at || order.updated_at) }}
              </p>
              <p v-else-if="order.due_date" class="text-sm text-secondary-600">
                {{ $t('orders.dueOn') }} {{ formatDate(order.due_date) }}
              </p>
            </div>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <button
              type="button"
              :aria-expanded="expanded === order.id"
              :aria-controls="'order-' + order.id"
              class="mr-auto inline-flex min-h-10 items-center gap-1.5 font-medium text-primary-700 hover:underline"
              @click="expanded = expanded === order.id ? '' : order.id"
            >
              <ChevronDownIcon
                aria-hidden="true"
                :class="{ 'rotate-180': expanded === order.id }"
                class="size-4"
              />
              {{ $t('accountUi.orderDetails') }}
              <span class="sr-only">{{ order.invoice_number || order.id }}</span>
            </button>
            <a
              v-if="order.invoice_url"
              :href="order.invoice_url"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 font-medium"
              :class="
                order.stripe_status === 'open'
                  ? 'border-primary-700 bg-primary-700 text-white hover:bg-primary-800'
                  : 'border-secondary-300 text-primary-700 hover:bg-primary-50'
              "
            >
              <ArrowTopRightOnSquareIcon class="size-4 shrink-0" aria-hidden="true" />
              {{
                $t(order.stripe_status === 'open' ? 'orders.paymentRequest' : 'orders.viewInvoice')
              }}
            </a>
            <a
              v-if="order.invoice_pdf"
              :href="order.invoice_pdf"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-10 items-center gap-2 rounded-lg border border-secondary-300 px-3 py-2 font-medium text-primary-700 hover:bg-primary-50"
              @click="downloadInvoice($event, order.invoice_pdf)"
            >
              <ArrowDownTrayIcon class="size-4 shrink-0" aria-hidden="true" />
              {{
                $t(
                  order.invoice_pdf.startsWith('/api/invoices/')
                    ? 'orders.salesInvoicePdf'
                    : 'orders.downloadPdf'
                )
              }}
            </a>
          </div>
          <div :id="'order-' + order.id" :hidden="expanded !== order.id">
            <div
              v-if="expanded === order.id"
              class="mt-3 rounded-lg border border-secondary-200 bg-secondary-50 p-3 text-sm text-secondary-700 sm:p-5"
            >
              <h3 class="sr-only">{{ $t('orders.itemsPurchased') }}</h3>
              <ul
                v-if="order.items.length"
                class="mb-4 divide-y divide-secondary-200 border-b border-secondary-200"
              >
                <li
                  v-for="item in order.items"
                  :key="item.id"
                  class="flex min-w-0 items-start gap-3 py-3 first:pt-0"
                >
                  <img
                    v-if="item.image_url"
                    :src="item.image_url"
                    alt=""
                    loading="lazy"
                    class="size-12 shrink-0 rounded-lg border border-secondary-200 bg-white object-contain"
                  />
                  <div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <p class="font-medium text-secondary-900">{{ item.product_name }}</p>
                    <p
                      v-if="item.product_sku || item.brand"
                      class="mt-1 text-xs text-secondary-600"
                    >
                      {{ [item.brand, item.product_sku].filter(Boolean).join(' · ') }}
                    </p>
                    <p class="mt-1 tabular-nums">
                      {{ item.quantity }} × {{ formatPrice(item.unit_price) }}
                    </p>
                  </div>
                  <p class="font-medium tabular-nums text-secondary-900">
                    {{ formatPrice(item.total_price) }}
                  </p>
                </li>
              </ul>
              <dl class="ml-auto max-w-sm space-y-2 tabular-nums">
                <div class="flex justify-between gap-2">
                  <dt>{{ $t('orders.subtotal') }}</dt>
                  <dd>{{ formatPrice(calculateSubtotal(order)) }}</dd>
                </div>
                <div v-if="order.shipping && order.shipping > 0" class="flex justify-between gap-2">
                  <dt>{{ $t('orders.shipping') }}</dt>
                  <dd>{{ formatPrice(order.shipping) }}</dd>
                </div>
                <div v-if="order.tax && order.tax > 0" class="flex justify-between gap-2">
                  <dt>{{ $t('orders.tax') }}</dt>
                  <dd>{{ formatPrice(order.tax) }}</dd>
                </div>
                <div
                  class="flex justify-between gap-2 border-t border-secondary-200 pt-2 font-semibold text-secondary-900"
                >
                  <dt>{{ $t('orders.total') }}</dt>
                  <dd>{{ formatPrice(order.total_amount) }}</dd>
                </div>
              </dl>
            </div>
          </div>
        </article>
      </div>
      <Pagination
        v-if="results.length"
        class="border-t border-secondary-200 p-4 sm:px-5"
        :page="page"
        :page-size="pageSize"
        :total="results.length"
        :busy="busy"
        :page-sizes="[10, 25, 50]"
        @change="goToPage"
        @size-change="resize"
      />
    </section>
  </div>
</template>

<script setup lang="ts">
import { usePriceFormatter } from '@/utils/price';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { routeLocationKey, routerKey } from 'vue-router';
import { useMediaQuery } from '@vueuse/core';
import { useI18n } from 'vue-i18n';
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  ChevronDownIcon,
  ClipboardDocumentListIcon,
  MagnifyingGlassIcon,
} from '@heroicons/vue/24/outline';
import Pagination from '../components/Pagination.vue';
import { useAuthStore } from '../stores/auth';
import { useOrderStore } from '../stores/orders';
import { downloadInvoice } from '../utils/invoice-download';
import type { OrderWithItems } from '../types';

type HistoryRow = Pick<
  OrderWithItems,
  | 'id'
  | 'invoice_number'
  | 'stripe_invoice_id'
  | 'order_date'
  | 'stripe_status'
  | 'status'
  | 'items'
  | 'total_amount'
  | 'paid_at'
  | 'updated_at'
  | 'due_date'
  | 'invoice_url'
  | 'invoice_pdf'
  | 'refunded_cents'
  | 'shipping'
  | 'subtotal'
  | 'tax'
>;
type InvoiceRow = Omit<HistoryRow, 'stripe_invoice_id' | 'stripe_status' | 'order_date'> & {
  order_id?: string;
  order_status: string;
  created_at: string;
};

const { t, locale } = useI18n();
const auth = useAuthStore();
const orderStore = useOrderStore();
const route = inject(routeLocationKey, null);
const router = inject(routerKey, null);
const initialLoad = ref(true);
const narrow = useMediaQuery('(max-width: 760px)');
const top = ref<HTMLElement>();
const searchField = ref<HTMLInputElement>();
const search = ref('');
const status = ref('');
const expanded = ref('');
const page = ref(1);
const pageSize = ref(10);

// The standard history request returns the most recent 50. Older pages use
// the same authenticated, read-only endpoint without changing the order store.
const batchSize = 50;
const older = ref<HistoryRow[]>([]);
const offset = ref(batchSize);
const exhausted = ref(false);
const loadingOlder = ref(false);
const olderFailed = ref(false);
let request: AbortController | undefined;
const busy = computed(() => orderStore.isLoading || loadingOlder.value);
const mayHaveOlder = computed(() => orderStore.orders.length >= batchSize && !exhausted.value);
const orders = computed(() => [...orderStore.orders, ...older.value]);

const paymentStatus = (order: HistoryRow) => order.stripe_status || order.status || 'pending';
const statuses = computed(() => Array.from(new Set(orders.value.map(paymentStatus))));
const results = computed(() => {
  const term = search.value.trim().toLowerCase();
  return orders.value.filter((order) => {
    if (status.value && paymentStatus(order) !== status.value) return false;
    if (!term) return true;
    const fields = [
      order.invoice_number,
      order.id,
      order.stripe_invoice_id,
      ...order.items.flatMap((item) => [item.product_name, item.product_sku, item.brand]),
    ];
    return fields.some((value) => value?.toLowerCase().includes(term));
  });
});
const visibleOrders = computed(() => {
  const first = (page.value - 1) * pageSize.value;
  return results.value.slice(first, first + pageSize.value);
});

watch(
  () => route?.query.search,
  (value) => {
    const term = typeof value === 'string' ? value : '';
    if (term !== search.value) status.value = '';
    search.value = term;
  },
  { immediate: true }
);
watch([search, status], () => {
  page.value = 1;
  expanded.value = '';
});
watch(search, (value) => {
  if (!route || !router || route.name !== 'Orders' || (route.query.search || '') === value) return;
  void router.replace({ query: { ...route.query, search: value || undefined } });
});
watch(results, (rows) => {
  page.value = Math.min(page.value, Math.max(1, Math.ceil(rows.length / pageSize.value)));
  if (status.value && !statuses.value.includes(status.value)) status.value = '';
});

function clearFilters() {
  search.value = '';
  status.value = '';
  searchField.value?.focus();
}

function goToPage(next: number) {
  page.value = next;
  expanded.value = '';
  void nextTick(() => top.value?.scrollIntoView?.({ block: 'start' }));
}
function resize(size: number) {
  pageSize.value = size;
  goToPage(1);
}

async function refreshOrders() {
  older.value = [];
  olderFailed.value = false;
  exhausted.value = false;
  offset.value = batchSize;
  await orderStore.refreshOrders();
}

async function loadOlder() {
  if (busy.value || !mayHaveOlder.value) return;
  loadingOlder.value = true;
  olderFailed.value = false;
  request = new AbortController();
  const { signal } = request;
  try {
    const gateway = import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:8787';
    const params = new URLSearchParams({ limit: String(batchSize), offset: String(offset.value) });
    const response = await auth.authenticatedFetch(gateway + '/api/invoices?' + params, {
      method: 'GET',
      signal,
    });
    if (!response.ok) throw new Error();
    const data = (await response.json()) as { invoices: InvoiceRow[]; total?: number };
    if (signal.aborted) return;
    const existing = new Set(orders.value.map((row) => row.id));
    const previous = results.value.length;
    for (const row of data.invoices) {
      const id = row.order_id || row.id;
      if (!id || existing.has(id)) continue;
      existing.add(id);
      older.value.push({
        ...row,
        id,
        stripe_invoice_id: row.id,
        stripe_status: row.status,
        status: row.order_status,
        order_date: row.created_at,
        items: row.items || [],
      });
    }
    offset.value += data.invoices.length;
    // Legacy responses report a count for this batch only. ERP reports the grand total.
    exhausted.value =
      data.invoices.length < batchSize ||
      (typeof data.total === 'number' && data.total > batchSize && data.total <= offset.value);
    if (results.value.length > previous) goToPage(Math.floor(previous / pageSize.value) + 1);
  } catch {
    if (!signal.aborted) olderFailed.value = true;
  } finally {
    loadingOlder.value = false;
  }
}

function formatDate(date: string | null) {
  if (!date) return '—';
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? '—'
    : parsed.toLocaleDateString(locale.value, { year: 'numeric', month: 'short', day: 'numeric' });
}
const formatPrice = usePriceFormatter();
function calculateSubtotal(order: HistoryRow) {
  if (order.items.length)
    return order.items.reduce((sum, item) => sum + (item.total_price || 0), 0);
  return order.subtotal || 0;
}

function statusText(value: string) {
  if (value === 'void') return t('orders.status.voided');
  if (value === 'pending') return t('common.status.pending');
  if (
    [
      'draft',
      'open',
      'paid',
      'refunded',
      'partially_refunded',
      'sent',
      'voided',
      'uncollectible',
    ].includes(value)
  ) {
    return t('orders.status.' + value);
  }
  return value;
}
function statusClass(value: string) {
  if (value === 'paid') return 'bg-success-50 text-success-700';
  if (['partially_refunded', 'open', 'sent'].includes(value))
    return 'bg-warning-50 text-warning-800';
  if (['void', 'voided', 'uncollectible'].includes(value)) return 'bg-danger-50 text-danger-800';
  return 'bg-secondary-100 text-secondary-700';
}

onMounted(async () => {
  await orderStore.subscribeToOrders();
  initialLoad.value = false;
});
onUnmounted(() => {
  request?.abort();
  orderStore.stopOrdersSubscription();
});
</script>
