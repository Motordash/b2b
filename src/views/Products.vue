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
import { MagnifyingGlassIcon, ExclamationCircleIcon } from '@heroicons/vue/24/outline';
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
  sortedPage,
  type CatalogState,
} from '../components/product/catalog';
import type { ProductListResponse, ProductWithRelations } from '../types/product';

defineOptions({ name: 'Products' });

const auth = useAuthStore();
const categoryStore = useCategoryStore();
const route = useRoute();
const router = useRouter();
const { locale } = useI18n();
const url =
  (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(/\/$/, '') +
  '/api/products?';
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
    const response = await auth.authenticatedFetch(url + params, { signal: request.signal });
    if (!response.ok) throw new Error('Catalogue request failed');
    const data: ProductListResponse = await response.json();
    if (request.signal.aborted) return;
    if (!Array.isArray(data.products) || !Number.isSafeInteger(data.total) || data.total < 0) {
      throw new Error('Invalid catalogue response');
    }
    const last = Math.max(1, Math.ceil(data.total / state.value.size));
    if (state.value.page > last) {
      await router.replace(catalogLocation({ ...state.value, page: last }));
      return;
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
    state.value = readCatalog(route.query, route.params.categoryId);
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
  <div class="space-y-5">
    <ProductsHeader
      :state="state"
      :total="total"
      :categories="categories"
      :loading="loading"
      :failed="failed"
      @update="update"
      @reset="reset"
    />

    <div
      v-if="categoryStore.error"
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
      <div v-if="loading" role="status">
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
      <div
        v-else
        class="grid"
        :class="
          state.view === 'grid'
            ? 'gap-4 min-[530px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
            : 'gap-2'
        "
      >
        <ProductCard
          v-for="product in results"
          :key="product.id"
          :product="product"
          :list="state.view === 'list'"
        />
      </div>
    </section>

    <Pagination
      v-if="!loading && !failed"
      :page="state.page"
      :page-size="state.size"
      :total="total"
      :page-sizes="pageSizes"
      class="pt-1"
      @change="update({ page: $event })"
      @size-change="update({ size: $event })"
    />
  </div>
</template>
