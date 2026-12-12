<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  AdjustmentsHorizontalIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ListBulletIcon,
  Squares2X2Icon,
  XMarkIcon,
} from '@heroicons/vue/24/outline';
import { useI18n } from 'vue-i18n';
import type { Category } from '../../types/category';
import { catalogLocation, priceRanges, sorts, type CatalogState } from './catalog';

const props = defineProps<{
  state: CatalogState;
  categories: Category[];
  total: number;
  loading: boolean;
  failed: boolean;
}>();
const emit = defineEmits<{
  update: [change: Partial<CatalogState>];
  reset: [];
}>();
const { t } = useI18n();
const expanded = ref(false);
const category = computed(() => props.categories.find((item) => item.id === props.state.category));
const subcategories = computed(() =>
  props.categories.filter((item) => item.parent_id === category.value?.id)
);
const pages = computed(() => Math.ceil(props.total / props.state.size));
const filters = computed(() => {
  const controls: { label: string; change: Partial<CatalogState> }[] = [];
  if (props.state.search)
    controls.push({ label: '“' + props.state.search + '”', change: { search: '' } });
  if (props.state.category)
    controls.push({
      label: category.value?.name || props.state.category,
      change: { category: '' },
    });
  if (props.state.price)
    controls.push({ label: priceRanges[props.state.price].label, change: { price: '' } });
  if (props.state.inStock)
    controls.push({ label: t('catalog.inStockOnly'), change: { inStock: false } });
  return controls;
});
</script>

<template>
  <div class="space-y-4">
    <header
      class="grid grid-cols-2 items-center gap-2 md:flex md:flex-wrap md:justify-between md:gap-3"
    >
      <div class="flex min-w-0 items-center gap-2.5 md:mr-auto">
        <h1 class="text-xl font-semibold tracking-tight text-secondary-900 sm:text-2xl">
          {{ $t('navigation.products') }}
        </h1>
        <span
          v-if="!loading && !failed"
          role="status"
          class="rounded-full bg-primary-100 px-2.5 py-1 text-sm font-medium tabular-nums text-primary-700"
        >
          <span aria-hidden="true">{{ total }}</span>
          <span class="sr-only">{{ $t('products.header.totalProducts', { total }) }}</span>
        </span>
      </div>
      <button
        type="button"
        class="row-start-2 flex min-h-11 items-center justify-center gap-2 rounded-lg border border-primary-200 bg-white px-2 text-sm font-semibold text-primary-700 md:hidden"
        :aria-expanded="expanded"
        aria-controls="catalog-controls"
        @click="expanded = !expanded"
      >
        <AdjustmentsHorizontalIcon class="size-5 shrink-0" aria-hidden="true" />
        {{ $t('quick.filters') }}
        <ChevronRightIcon aria-hidden="true" class="size-4" :class="{ 'rotate-90': expanded }" />
      </button>
      <div class="col-start-2 row-start-2 grid md:block"><slot /></div>
      <div class="col-start-2 row-start-1 flex flex-wrap items-center justify-end gap-2 sm:gap-3">
        <div
          v-if="pages > 1 && !failed"
          class="hidden items-center gap-1 text-sm tabular-nums text-secondary-600 md:flex"
        >
          <button
            type="button"
            class="quick-page"
            :aria-label="$t('portal.previous')"
            :disabled="loading || state.page <= 1"
            @click="emit('update', { page: state.page - 1 })"
          >
            <ChevronLeftIcon aria-hidden="true" class="size-4" />
          </button>
          <span>{{ state.page }} / {{ pages }}</span>
          <button
            type="button"
            class="quick-page"
            :aria-label="$t('portal.next')"
            :disabled="loading || state.page >= pages"
            @click="emit('update', { page: state.page + 1 })"
          >
            <ChevronRightIcon aria-hidden="true" class="size-4" />
          </button>
        </div>
        <div class="inline-flex rounded-lg border border-secondary-200 bg-white p-0.5">
          <button
            v-for="mode in ['list', 'grid'] as const"
            :key="mode"
            type="button"
            :aria-pressed="state.view === mode"
            :aria-label="$t('products.header.viewModes.' + mode)"
            :title="$t('products.header.viewModes.' + mode)"
            class="inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-md px-2.5 text-sm font-medium"
            :class="
              state.view === mode
                ? 'bg-primary-700 text-white'
                : 'text-secondary-600 hover:bg-primary-50'
            "
            @click="emit('update', { view: mode })"
          >
            <component
              :is="mode === 'grid' ? Squares2X2Icon : ListBulletIcon"
              class="size-5"
              aria-hidden="true"
            />
            <span class="hidden lg:inline">{{ $t('quick.' + mode) }}</span>
          </button>
        </div>
      </div>
    </header>

    <div
      class="rounded-xl border border-secondary-200 bg-white"
      :class="expanded ? '' : 'hidden md:block'"
    >
      <div
        id="catalog-controls"
        :class="expanded ? 'grid' : 'hidden'"
        class="grid-cols-1 items-end gap-3 px-4 pb-4 pt-3 sm:grid-cols-2 md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.15fr)] lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.85fr)_auto_minmax(0,1fr)] lg:gap-5"
      >
        <label class="field">
          {{ $t('products.filters.category') }}
          <select
            :value="state.category"
            @change="emit('update', { category: ($event.target as HTMLSelectElement).value })"
          >
            <option value="">{{ $t('portal.allCategories') }}</option>
            <option v-if="state.category && !category" :value="state.category">
              {{ state.category }}
            </option>
            <option v-for="item in categories" :key="item.id" :value="item.id">
              {{ item.name }}
            </option>
          </select>
        </label>
        <label class="field">
          {{ $t('products.filters.priceRange') }}
          <select
            :value="state.price"
            @change="
              emit('update', {
                price: ($event.target as HTMLSelectElement).value as CatalogState['price'],
              })
            "
          >
            <option value="">{{ $t('catalog.allPrices') }}</option>
            <option v-for="(range, key) in priceRanges" :key="key" :value="key">
              {{ range.label }}
            </option>
          </select>
        </label>
        <label
          class="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium text-secondary-700 md:col-span-3 md:row-start-2 lg:col-span-1 lg:row-start-auto lg:pr-4"
        >
          <input
            type="checkbox"
            :checked="state.inStock"
            class="size-4.5 accent-primary-700"
            @change="emit('update', { inStock: ($event.target as HTMLInputElement).checked })"
          />
          {{ $t('catalog.inStockOnly') }}
        </label>
        <label class="field">
          {{ $t('catalog.sortPage') }}
          <select
            :value="state.sort"
            @change="
              emit('update', {
                sort: ($event.target as HTMLSelectElement).value as CatalogState['sort'],
              })
            "
          >
            <option value="">{{ $t('catalog.defaultOrder') }}</option>
            <option v-for="item in sorts" :key="item" :value="item">
              {{ $t('products.header.sort.' + item) }}
            </option>
          </select>
        </label>
      </div>
    </div>

    <div v-if="filters.length" class="flex flex-wrap items-center gap-2">
      <button
        v-for="filter in filters"
        :key="Object.keys(filter.change)[0]"
        type="button"
        :aria-label="$t('catalog.removeFilter', { label: filter.label })"
        class="inline-flex min-h-9 max-w-full items-center gap-2 rounded-full border border-primary-200 bg-primary-50 px-3 py-1 text-sm font-medium text-primary-800 hover:border-primary-400"
        @click="emit('update', filter.change)"
      >
        <span class="truncate">{{ filter.label }}</span>
        <XMarkIcon aria-hidden="true" class="size-4 shrink-0" />
      </button>
      <button
        v-if="filters.length > 1"
        type="button"
        class="min-h-9 px-2 text-sm font-medium text-primary-700 underline underline-offset-4"
        @click="emit('reset')"
      >
        {{ $t('catalog.clearAll') }}
      </button>
    </div>
    <div
      v-if="category && (category.description || subcategories.length)"
      class="text-sm text-secondary-600 [overflow-wrap:anywhere]"
    >
      <p v-if="category.description" class="mb-2">{{ category.description }}</p>
      <nav
        v-if="subcategories.length"
        class="flex flex-wrap items-center gap-x-5 gap-y-1"
        :aria-label="$t('categoryCard.subcategories')"
      >
        <span>{{ $t('categoryCard.subcategories') }}</span>
        <RouterLink
          v-for="child in subcategories"
          :key="child.id"
          :to="catalogLocation({ ...state, category: child.id, page: 1 })"
          class="inline-flex min-h-9 items-center gap-1 font-medium text-primary-700 hover:underline"
        >
          {{ child.name }}
          <ChevronRightIcon aria-hidden="true" class="size-3.5 shrink-0" />
        </RouterLink>
      </nav>
    </div>
  </div>
</template>

<style scoped>
@reference '../../style.css';
.quick-page {
  @apply inline-flex size-10 items-center justify-center rounded-lg text-primary-700 enabled:hover:bg-primary-100 disabled:text-secondary-400;
}
.field {
  @apply flex min-w-0 flex-col gap-1.5 text-xs font-semibold text-secondary-600;
}
.field select {
  @apply min-h-10 w-full min-w-0 truncate rounded-lg border border-secondary-300 bg-white px-2.5 text-base font-normal text-secondary-800 hover:border-primary-400 sm:text-sm;
}
</style>
