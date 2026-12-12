<script setup lang="ts">
import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useEventBus } from '@vueuse/core';
import { usePriceFormatter } from '@/utils/price';
import { useCartStore } from '@/stores/cart';
import { catalogPage, validQuantity, type Entry } from '@/components/product/quickOrder';
import { useQuickOrder } from '@/components/product/useQuickOrder';
import QuickOrderTable from '@/components/product/QuickOrderTable.vue';
import OrderImport from '@/components/product/OrderImport.vue';
import {
  MagnifyingGlassIcon,
  ExclamationCircleIcon,
  ClipboardDocumentListIcon,
  ShoppingCartIcon,
  CheckCircleIcon,
  ArrowLeftIcon,
} from '@heroicons/vue/24/outline';
import { useAuthStore } from '../stores/auth';
import { useCategoryStore } from '../stores/categories';
import ProductCard from '../components/product/ProductCard.vue';
import ProductsHeader from '../components/product/ProductsHeader.vue';
import Pagination from '../components/Pagination.vue';
import {
  catalogLocation,
  catalogParams,
  pageSizes,
  readCatalog,
  rememberDisplay,
  sortedPage,
  type CatalogState,
} from '../components/product/catalog';
import type { ProductWithRelations } from '../types/product';

defineOptions({ name: 'Products' });

const auth = useAuthStore();
const categoryStore = useCategoryStore();
const route = useRoute();
const router = useRouter();
const { locale } = useI18n();
const importOpen = ref(false);
const format = usePriceFormatter();
const cart = useCartStore();
const openCart = useEventBus('4tparts:open-cart');
const {
  draft,
  reviewing,
  problemIds,
  undo,
  entries,
  mistakes,
  review,
  tooMany,
  pieces,
  amount,
  edit,
  merge,
  showReview,
  add,
  restore,
} = useQuickOrder();

const invalidCodes = computed(() =>
  entries.value
    .filter((row) => !validQuantity(row.input))
    .map((row) => row.product.b2b_sku || row.product.name)
);

function applyImport(rows: Entry[]) {
  importOpen.value = false;
  merge(rows);
  products.value = products.value.map((product) => draft.value.get(product.id)?.product ?? product);
}

const state = ref(readCatalog(route.query, route.params.categoryId));
const products = shallowRef<ProductWithRelations[]>([]);
const total = ref(0);
const loading = ref(false);
const failed = ref(false);
const categories = computed(() => categoryStore.categories.filter((item) => item.is_active));
const results = computed(() => sortedPage(products.value, state.value.sort, locale.value));
const hasFilters = computed(() =>
  Boolean(state.value.price || state.value.search || state.value.category || state.value.inStock)
);

function update(change: Partial<CatalogState>) {
  if (change.view || change.size) rememberDisplay(change);
  const presentationOnly = 'view' in change || 'sort' in change;
  const next = {
    ...state.value,
    page: presentationOnly ? state.value.page : 1,
    ...change,
  };
  if (presentationOnly) return router.replace(catalogLocation(next));
  return router.push(catalogLocation(next));
}

function reset() {
  return update({ category: '', price: '', search: '', inStock: false });
}

// The home carousel and admin tables also request products. Keep this page local so one
// screen cannot overwrite another, and ignore late replies after a route/filter change.
let pending: AbortController | undefined;
let activeParams = '';
let returnTo: { path: string; top: number } | undefined;

async function load() {
  pending?.abort();
  const request = new AbortController();
  pending = request;
  const params = catalogParams(state.value);
  activeParams = params;
  loading.value = true;
  failed.value = false;
  try {
    const data = await catalogPage(
      auth.authenticatedFetch,
      new URLSearchParams(params),
      request.signal
    );
    if (request.signal.aborted) return;
    if (!Array.isArray(data.products) || !Number.isSafeInteger(data.total) || data.total < 0) {
      throw new Error('Invalid catalogue response');
    }
    const last = Math.max(1, Math.ceil(data.total / state.value.size));
    if (state.value.page > last) {
      await router.replace(catalogLocation({ ...state.value, page: last }));
      return;
    }
    for (const product of data.products) {
      const selected = draft.value.get(product.id);
      if (selected) selected.product = product;
    }
    products.value = data.products;
    total.value = data.total;
  } catch {
    if (request.signal.aborted) return;
    products.value = [];
    total.value = 0;
    failed.value = true;
  } finally {
    if (pending === request) {
      loading.value = false;
      pending = undefined;
    }
  }
}

watch(
  () => route.fullPath,
  () => {
    if (route.name !== 'Products' && route.name !== 'CategoryProducts') {
      if (pending || route.name !== 'ProductDetail') {
        pending?.abort();
        activeParams = '';
        returnTo = undefined;
      }
      return;
    }
    const next = readCatalog(route.query, route.params.categoryId);
    if (next.search !== state.value.search || next.category !== state.value.category)
      reviewing.value = false;
    state.value = next;
    if (catalogParams(state.value) !== activeParams) void load();
  },
  { immediate: true }
);

onMounted(() => {
  if (!categoryStore.hasCategories && !categoryStore.isLoading)
    void categoryStore.fetchCategories();
});

onBeforeRouteLeave((to, from) => {
  returnTo = to.name === 'ProductDetail' ? { path: from.fullPath, top: window.scrollY } : undefined;
});

onActivated(async () => {
  const position = returnTo;
  returnTo = undefined;
  if (!position || position.path !== route.fullPath) return;
  await nextTick();
  requestAnimationFrame(() => {
    if (position.path === route.fullPath)
      window.scrollTo({ top: position.top, behavior: 'instant' });
  });
});

onBeforeUnmount(() => pending?.abort());
</script>

<template>
  <div class="space-y-3 md:space-y-5">
    <OrderImport
      v-if="importOpen"
      :invalid-codes="invalidCodes"
      @close="importOpen = false"
      @apply="applyImport"
    />
    <header v-if="reviewing" class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <button
          type="button"
          class="mb-1 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-primary-700 hover:underline"
          @click="showReview(false)"
        >
          <ArrowLeftIcon class="size-4" aria-hidden="true" />{{ $t('catalog.backToResults') }}
        </button>
        <h1 class="text-2xl font-semibold tracking-tight">
          {{ $t('quick.selection') }} <span class="text-secondary-500">({{ entries.length }})</span>
        </h1>
      </div>
      <button
        v-if="mistakes.length || problemIds"
        class="min-h-11 rounded-lg border border-secondary-300 bg-white px-3 text-sm font-semibold text-primary-700"
        @click="showReview(true, !problemIds)"
      >
        {{ problemIds ? $t('quick.all') : $t('quick.exceptions', { count: mistakes.length }) }}
      </button>
    </header>
    <ProductsHeader
      v-else
      :state="state"
      :total="total"
      :categories="categories"
      :loading="loading"
      :failed="failed"
      @update="update"
      @reset="reset"
    >
      <button
        type="button"
        class="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-primary-200 bg-white px-1 text-sm font-semibold text-primary-700 hover:bg-primary-50 min-[395px]:px-3"
        @click="importOpen = true"
      >
        <ClipboardDocumentListIcon class="hidden size-5 min-[395px]:block" aria-hidden="true" />
        {{ $t('quick.import') }}
      </button>
    </ProductsHeader>

    <div
      v-if="categoryStore.error && !reviewing"
      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-warning-900"
      role="alert"
    >
      {{ $t('categories.error') }}
      <button
        type="button"
        class="font-semibold underline"
        @click="categoryStore.fetchCategories()"
      >
        {{ $t('portal.retry') }}
      </button>
    </div>

    <section :aria-label="$t('navigation.products')" :aria-busy="loading">
      <QuickOrderTable v-if="reviewing" :products="review" :draft="draft" reviewing @edit="edit" />
      <div v-else-if="loading" role="status">
        <span class="sr-only">{{ $t('products.header.loading') }}</span>
        <div
          class="grid gap-4"
          :class="
            state.view === 'grid' ? 'min-[530px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : ''
          "
          aria-hidden="true"
        >
          <div
            v-for="i in 4"
            :key="i"
            class="flex animate-pulse gap-4 rounded-xl border border-secondary-200 bg-white p-4"
            :class="state.view === 'grid' ? 'flex-col' : 'items-center'"
          >
            <div
              class="rounded-lg bg-secondary-100"
              :class="state.view === 'grid' ? 'h-44' : 'size-20'"
            ></div>
            <div class="flex-1 space-y-3">
              <div class="h-4 w-3/4 rounded bg-secondary-100"></div>
              <div class="h-3 w-1/2 rounded bg-secondary-100"></div>
              <div class="h-5 w-1/3 rounded bg-secondary-100"></div>
            </div>
          </div>
        </div>
      </div>

      <div
        v-else-if="failed || !results.length"
        class="rounded-xl border border-secondary-200 bg-white px-5 py-14 text-center"
        :role="failed ? 'alert' : 'status'"
      >
        <component
          :is="failed ? ExclamationCircleIcon : MagnifyingGlassIcon"
          aria-hidden="true"
          class="mx-auto mb-3 size-9 text-primary-500"
        />
        <h2 class="text-lg font-semibold text-secondary-900">
          {{ failed ? $t('catalog.fetchError') : $t('products.header.noProducts') }}
        </h2>
        <p v-if="hasFilters && !failed" class="mt-1 text-sm text-secondary-600">
          {{ $t('products.empty.description') }}
        </p>
        <button
          v-if="failed || hasFilters"
          type="button"
          class="mt-5 rounded-lg bg-primary-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-800"
          @click="failed ? load() : reset()"
        >
          {{ failed ? $t('portal.retry') : $t('portal.allProducts') }}
        </button>
      </div>
      <template v-else-if="state.view === 'list'">
        <div
          class="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-xs text-secondary-600"
        >
          <span>{{ $t('quick.hint') }}</span>
          <span class="hidden sm:inline">{{ $t('quick.keys') }}</span>
        </div>
        <QuickOrderTable :products="results" :draft="draft" :reviewing="false" @edit="edit" />
      </template>
      <div v-else class="grid gap-4 min-[530px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <ProductCard v-for="product in results" :key="product.id" :product="product" />
      </div>
    </section>

    <Pagination
      v-if="!reviewing && !loading && !failed"
      :page="state.page"
      :page-size="state.size"
      :total="total"
      :page-sizes="pageSizes"
      class="pt-1"
      @change="update({ page: $event })"
      @size-change="update({ size: $event })"
    />
    <div
      v-if="entries.length || undo"
      class="order-tray sticky z-20 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-primary-200 bg-white p-3 text-sm shadow-lg sm:px-5"
    >
      <template v-if="entries.length">
        <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1" aria-live="polite">
          <button
            type="button"
            class="min-h-10 font-semibold text-primary-700 underline decoration-primary-300 underline-offset-4"
            @click="showReview(!reviewing)"
          >
            {{
              reviewing
                ? $t('catalog.back')
                : $t('quick.selected', { count: entries.length }, entries.length)
            }}
          </button>
          <span v-if="tooMany" class="font-medium text-danger-700">{{ $t('quick.tooMany') }}</span>
          <button
            v-else-if="mistakes.length"
            type="button"
            class="min-h-10 font-semibold text-danger-700 underline underline-offset-4"
            @click="showReview(true, true)"
          >
            {{ $t('quick.exceptions', { count: mistakes.length }) }}
          </button>
          <div v-else class="ml-auto text-right tabular-nums">
            <div class="text-lg font-semibold">{{ format(amount) }}</div>
            <div class="text-xs text-secondary-600">
              {{ $t('quick.units', { count: pieces }, pieces) }} · {{ $t('quick.exVat') }}
            </div>
          </div>
        </div>
        <button
          type="button"
          class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary-700 px-5 font-semibold text-white enabled:hover:bg-primary-800 disabled:opacity-50 sm:w-auto"
          :disabled="tooMany || !!mistakes.length"
          @click="add"
        >
          <ShoppingCartIcon class="size-5" aria-hidden="true" /> {{ $t('productDetail.addToCart') }}
        </button>
      </template>
      <template v-else>
        <span
          class="mr-auto inline-flex items-center gap-1.5 font-semibold text-success-700"
          role="status"
        >
          <CheckCircleIcon class="size-5" aria-hidden="true" />
          <span class="sm:hidden">{{ $t('quick.added') }}</span>
          <span class="hidden sm:inline">{{ $t('productDetail.addedToCart') }}</span>
        </span>
        <button
          type="button"
          class="min-h-10 font-medium text-primary-700 underline underline-offset-4"
          @click="restore"
        >
          {{ $t('quick.undo') }}
        </button>
        <button
          type="button"
          class="min-h-11 w-full rounded-lg bg-primary-700 px-4 font-semibold text-white hover:bg-primary-800 sm:w-auto"
          @click="openCart.emit()"
        >
          {{ $t('navigation.cart') }} · {{ format(cart.subtotal) }}
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.order-tray {
  bottom: max(0.75rem, env(safe-area-inset-bottom));
}
:global(body:has(form[action='/_exit']) .order-tray) {
  bottom: 2.5rem;
}
</style>
