<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowRightIcon,
  ChevronDownIcon,
  PhotoIcon,
  ArrowPathIcon,
} from '@heroicons/vue/24/outline';
import { useAuthStore } from '@/stores/auth';
import type { ProductWithRelations } from '@/types/product';
import { priceFormatter } from '@/utils/price';
import ProductCard from './ProductCard.vue';
import StockLabel from './StockLabel.vue';
import { clearViewed, homeRequests, recentlyViewed, type PreviousOrder } from './history';

const props = defineProps<{ account: string }>();
const auth = useAuthStore();
const { t, locale } = useI18n();
const currency = computed(() => priceFormatter(locale.value));
const shortDate = computed(
  () => new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'short', year: 'numeric' })
);
const controller = new AbortController();
const requests = homeRequests(auth.authenticatedFetch, controller.signal);
const orders = shallowRef<PreviousOrder[]>([]);
const checked = ref(0);
const loading = ref(false);
const historyError = ref(false);
const products = ref(new Map<string, ProductWithRelations | null>());
const retrying = ref(new Set<string>());
const viewed = ref(recentlyViewed(props.account));
const recent = shallowRef<ProductWithRelations[]>([]);
const recentBusy = ref(false);
const recentError = ref(false);
const failedImages = ref(new Set<string>());

const rows = computed(() => {
  const seen = new Set<string>();
  return orders.value.slice(0, checked.value).flatMap((line) => {
    const product = products.value.get(line.id);
    // null is a removed product. A transient error remains retryable.
    if (product === null || (product && seen.has(product.id))) return [];
    if (product) seen.add(product.id);
    return [{ line, product }];
  });
});
const hasMore = computed(() => checked.value < orders.value.length);

function previous(line: PreviousOrder) {
  const date = new Date(line.date);
  const label = t('portal.lastOrdered', { count: line.quantity }, line.quantity);
  return line.date && Number.isFinite(date.getTime())
    ? label + ' · ' + shortDate.value.format(date)
    : label;
}

async function checkProduct(line: PreviousOrder) {
  if (retrying.value.has(line.id)) return;
  retrying.value.add(line.id);
  try {
    const product = await requests.product(line.id, true);
    if (!controller.signal.aborted) products.value.set(line.id, product);
  } catch {
    // Keep the original order reference, never a stale price or a purchase button.
  } finally {
    retrying.value.delete(line.id);
  }
}

async function loadOrders() {
  if (loading.value) return;
  loading.value = true;
  historyError.value = false;
  try {
    if (!orders.value.length) orders.value = await requests.orders();
    const before = rows.value.length;
    while (hasMore.value && !controller.signal.aborted && rows.value.length === before) {
      const batch = orders.value.slice(checked.value, checked.value + 3);
      await Promise.all(batch.map(checkProduct));
      checked.value += batch.length;
    }
  } catch {
    historyError.value = !controller.signal.aborted;
  } finally {
    loading.value = false;
  }
}

async function loadRecent() {
  if (!viewed.value.length || recentBusy.value) return;
  recentBusy.value = true;
  const results = await Promise.allSettled(viewed.value.map((id) => requests.product(id)));
  recentBusy.value = false;
  if (controller.signal.aborted || !viewed.value.length) return;
  recentError.value = results.some((result) => result.status === 'rejected');
  recent.value = results.flatMap((result) =>
    result.status === 'fulfilled' && result.value ? [result.value] : []
  );
}

function clear() {
  clearViewed(props.account);
  viewed.value = [];
  recent.value = [];
  recentError.value = false;
  void nextTick(() =>
    document
      .querySelector<HTMLElement>('section[aria-labelledby="catalog-preview"] a')
      ?.focus({ preventScroll: true })
  );
}

onMounted(() => {
  if (auth.user?.stripe_customer_id) void loadOrders();
  void loadRecent();
});
onBeforeUnmount(() => controller.abort());
</script>

<template>
  <section
    v-if="loading || historyError || rows.length"
    aria-labelledby="home-reorder"
    :aria-busy="loading"
  >
    <div class="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h2 id="home-reorder" class="text-lg font-semibold tracking-tight">
        {{ t('portal.reorder') }}
      </h2>
      <RouterLink class="portal-link" to="/orders"
        >{{ t('portal.previousOrders') }}
        <ArrowRightIcon class="size-4" aria-hidden="true" />
      </RouterLink>
    </div>
    <div v-if="historyError" class="history-row" role="status">
      {{ t('portal.historyError') }}
      <button type="button" class="portal-link" @click="loadOrders">{{ t('portal.retry') }}</button>
    </div>
    <div v-else class="space-y-2.5">
      <template v-for="{ line, product } of rows" :key="line.id">
        <ProductCard v-if="product" :product="product" :previous-quantity="line.quantity" list>
          <template #previous>{{ previous(line) }}</template>
        </ProductCard>
        <div v-else class="history-row">
          <div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <h3 class="font-semibold">{{ line.name }}</h3>
            <p class="mt-1 font-medium text-primary-700">{{ previous(line) }}</p>
          </div>
          <span class="text-secondary-600">{{ t('portal.checkFailed') }}</span>
          <button
            type="button"
            class="portal-link min-h-10"
            :disabled="retrying.has(line.id)"
            @click="checkProduct(line)"
          >
            <ArrowPathIcon
              aria-hidden="true"
              :class="{ 'animate-spin': retrying.has(line.id) }"
              class="size-4"
            />
            {{ t('portal.retry') }}<span class="sr-only">{{ line.name }}</span>
          </button>
        </div>
      </template>
      <div
        v-if="loading"
        class="h-24 rounded-xl border border-secondary-200 bg-white motion-safe:animate-pulse"
        role="status"
      >
        <span class="sr-only">{{ t('orders.loading') }}</span>
      </div>
      <button v-else-if="hasMore" type="button" class="portal-link min-h-10" @click="loadOrders">
        {{ t('portal.moreOrders') }} <ChevronDownIcon aria-hidden="true" class="size-4" />
      </button>
    </div>
  </section>
  <section
    v-if="viewed.length && (recentBusy || recentError || recent.length)"
    aria-labelledby="home-viewed"
    :aria-busy="recentBusy"
  >
    <div class="mb-2 flex flex-wrap items-center justify-between gap-x-3">
      <h2 id="home-viewed" class="text-lg font-semibold tracking-tight">
        {{ t('portal.viewed') }}
      </h2>
      <button
        type="button"
        class="min-h-10 text-sm font-medium text-secondary-600 hover:text-primary-800 hover:underline"
        @click="clear"
      >
        {{ t('portal.clearViewed') }}
      </button>
    </div>
    <div
      v-if="recentBusy && !recent.length"
      class="h-32 rounded-xl border border-secondary-200 bg-white motion-safe:animate-pulse"
      role="status"
    >
      <span class="sr-only">{{ t('products.header.loading') }}</span>
    </div>
    <div
      v-if="recent.length"
      class="grid gap-3"
      :class="{
        'sm:grid-cols-2': recent.length >= 2,
        'lg:grid-cols-3': recent.length === 3,
        'xl:grid-cols-4': recent.length === 4,
      }"
    >
      <RouterLink
        v-for="product of recent"
        :key="product.id"
        :to="{ name: 'ProductDetail', params: { id: product.id } }"
        class="group flex min-w-0 items-center gap-3 rounded-xl border border-secondary-200 bg-white p-3 transition-colors hover:border-primary-300"
      >
        <div class="grid size-20 shrink-0 place-items-center rounded-lg">
          <img
            v-if="product.image_url && !failedImages.has(product.id)"
            :src="product.image_url"
            alt=""
            class="size-20 object-contain"
            decoding="async"
            @error="failedImages.add(product.id)"
          />
          <PhotoIcon v-else aria-hidden="true" class="size-8 text-secondary-400" />
        </div>
        <div
          class="min-w-0 flex-1"
          :class="{
            'sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-x-3':
              recent.length === 1,
          }"
        >
          <p v-if="product.b2b_sku" class="truncate font-mono text-xs text-secondary-600">
            {{ product.b2b_sku }}
          </p>
          <h3
            :title="product.name"
            class="my-1 line-clamp-2 text-sm font-semibold group-hover:text-primary-600 [overflow-wrap:anywhere]"
          >
            {{ product.name }}
          </h3>
          <div
            class="flex flex-wrap items-center gap-x-3 gap-y-1"
            :class="{ 'sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:pr-3': recent.length === 1 }"
          >
            <span class="text-base font-semibold tabular-nums">{{
              currency.format(product.price)
            }}</span>
            <StockLabel :product="product" />
          </div>
        </div>
      </RouterLink>
    </div>
    <div
      v-if="recentError"
      class="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-secondary-600"
      role="status"
    >
      {{ t('portal.recentError') }}
      <button type="button" class="portal-link min-h-10" :disabled="recentBusy" @click="loadRecent">
        {{ t('portal.retry') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
@reference '../../style.css';
.history-row {
  @apply flex flex-col gap-2 rounded-xl border border-secondary-200 bg-white px-4 py-3 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5;
}
</style>
