<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ArrowRightIcon, MagnifyingGlassIcon, Squares2X2Icon } from '@heroicons/vue/24/outline';
import { useCategoryStore } from '../stores/categories';
import CategoryCard from '../components/CategoryCard.vue';
import type { Category } from '../types/category';

const store = useCategoryStore();
const filter = ref('');
const active = computed(() => store.categories.filter((item) => item.is_active));

// Make every active level navigable, including children whose parent is no longer visible.
const groups = computed(() => {
  const items = active.value;
  const byId = new Map(items.map((item) => [item.id, item]));
  const roots = items.filter((item) => !item.parent_id || !byId.has(item.parent_id));
  const children = new Map<string, Category[]>();
  for (const item of items) {
    if (!item.parent_id) continue;
    const group = children.get(item.parent_id) ?? [];
    group.push(item);
    children.set(item.parent_id, group);
  }
  const seen = new Set<string>();
  const collect = (item: Category): Category[] => {
    if (seen.has(item.id)) return [];
    seen.add(item.id);
    return [item, ...(children.get(item.id) || []).flatMap(collect)];
  };
  return roots.map((item) => ({ item, descendants: collect(item).slice(1) }));
});

const visible = computed(() => {
  const query = filter.value.trim().toLowerCase();
  if (!query) return groups.value;
  return groups.value.filter(({ item, descendants }) =>
    [item, ...descendants].some((entry) => entry.name.toLowerCase().includes(query))
  );
});

onMounted(() => {
  if (!store.hasCategories && !store.isLoading) void store.fetchCategories();
});
</script>

<template>
  <div class="space-y-5">
    <header class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <h1 class="text-2xl font-semibold tracking-tight text-secondary-900">
        {{ $t('categories.title') }}
      </h1>
      <RouterLink
        to="/products"
        class="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary-700 hover:underline"
      >
        {{ $t('portal.allProducts') }}
        <ArrowRightIcon aria-hidden="true" class="size-4" />
      </RouterLink>
    </header>

    <div
      v-if="store.isLoading && !store.hasCategories"
      class="py-16 text-center text-sm text-secondary-600"
      role="status"
    >
      {{ $t('categories.loading') }}
    </div>
    <div
      v-else-if="store.error"
      role="alert"
      class="rounded-xl border border-secondary-200 bg-white p-8 text-center"
    >
      <p class="mb-4 font-medium text-secondary-900">{{ $t('categories.error') }}</p>
      <button
        type="button"
        class="rounded-lg bg-primary-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-800"
        @click="store.fetchCategories()"
      >
        {{ $t('portal.retry') }}
      </button>
    </div>

    <template v-else>
      <label v-if="active.length > 8 || filter" class="relative block max-w-md">
        <MagnifyingGlassIcon
          aria-hidden="true"
          class="pointer-events-none absolute top-3 left-3 size-5 text-secondary-500"
        />
        <input
          v-model="filter"
          type="search"
          :placeholder="$t('catalog.categorySearch')"
          :aria-label="$t('catalog.categorySearch')"
          class="h-11 w-full rounded-lg border border-secondary-300 bg-white pr-3 pl-10 text-base sm:text-sm"
        />
      </label>
      <div
        v-if="!visible.length"
        role="status"
        class="rounded-xl border border-secondary-200 bg-white p-8 text-center"
      >
        <Squares2X2Icon class="mx-auto mb-3 size-8 text-primary-500" aria-hidden="true" />
        <h2 class="text-lg font-semibold text-secondary-900">
          {{ filter ? $t('catalog.noCategories') : $t('categories.noCategories') }}
        </h2>
        <button
          v-if="filter"
          type="button"
          class="mt-3 min-h-10 px-3 text-sm font-semibold text-primary-700 underline"
          @click="filter = ''"
        >
          {{ $t('catalog.clearAll') }}
        </button>
      </div>
      <div v-else class="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <CategoryCard
          v-for="group in visible"
          :key="group.item.id"
          :category="group.item"
          :subcategories="group.descendants"
        />
      </div>
    </template>
  </div>
</template>
