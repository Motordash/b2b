<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { onClickOutside, onKeyStroke, useMediaQuery } from '@vueuse/core';
import {
  ArrowUpRightIcon,
  ClipboardDocumentListIcon,
  CubeIcon,
  MagnifyingGlassIcon,
  Squares2X2Icon,
  XMarkIcon,
  Cog6ToothIcon,
} from '@heroicons/vue/24/outline';
import { catalogLocation, readCatalog } from './product/catalog';
import { usePortalLinks } from './portalLinks';
import { useAuthStore } from '@/stores/auth';
import { useCategoryStore } from '@/stores/categories';
import type { Product } from '@/types/product';

type Match = {
  label: string;
  detail?: string;
  to: RouteLocationRaw;
  icon: typeof CubeIcon;
  image?: string | null;
};
const props = defineProps<{ disabled?: boolean }>();
const api = (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(/\/$/, '');
const auth = useAuthStore();
const categories = useCategoryStore();
const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const links = usePortalLinks();
const form = ref<HTMLFormElement>();
const field = ref<HTMLInputElement>();
const open = ref(false);
const value = ref('');
const query = computed(() => value.value.trim());
const cursor = ref(-1);
const products = ref<Product[]>([]);
const status = ref<'idle' | 'searching' | 'done' | 'failed'>('idle');
const narrow = useMediaQuery('(max-width: 1079px)');

function syncRoute() {
  open.value = false;
  const term = route.query.search;
  value.value =
    (route.name === 'Products' || route.name === 'CategoryProducts') && typeof term === 'string'
      ? term.trim().slice(0, 140)
      : '';
}
watch(() => route.fullPath, syncRoute, { immediate: true });
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) open.value = false;
  }
);
onClickOutside(form, () => {
  open.value = false;
});
function isModifiedKey(event: KeyboardEvent) {
  return (
    event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented
  );
}
onKeyStroke('/', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (
    isModifiedKey(event) ||
    props.disabled ||
    target?.closest('input, textarea, select, [contenteditable], [role="dialog"], dialog') ||
    document.querySelector('dialog[open], [aria-modal="true"]:not(dialog):not([hidden])')
  )
    return;
  event.preventDefault();
  field.value?.focus();
  field.value?.select();
});

watch([query, open], ([term, visible], [previous], cleanup) => {
  if (!visible || previous !== term) cursor.value = -1;
  products.value = [];
  status.value = 'idle';
  if (!visible || !term) return;
  if (!categories.hasCategories && !categories.isLoading && !categories.error)
    void categories.fetchCategories();
  if (term.length < 2) return;
  status.value = 'searching';
  const controller = new AbortController();
  const timer = window.setTimeout(async () => {
    const params = new URLSearchParams({ search: term, limit: '4', offset: '0' });
    try {
      const response = await auth.authenticatedFetch(api + '/api/products?' + params, {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Product search failed');
      const result: { products: Product[] } = await response.json();
      if (controller.signal.aborted) return;
      products.value = result.products.slice(0, 4);
      status.value = 'done';
    } catch {
      if (!controller.signal.aborted) status.value = 'failed';
    }
  }, 260);
  cleanup(() => {
    window.clearTimeout(timer);
    controller.abort();
  });
});

const catalogTarget = computed<RouteLocationRaw>(() => {
  const inCatalog = route.name === 'Products' || route.name === 'CategoryProducts';
  const current = readCatalog(inCatalog ? route.query : {}, '');
  // A global search starts in the full catalogue. Keep the buyer's display preferences.
  return catalogLocation({
    ...readCatalog({}, ''),
    view: current.view,
    size: current.size,
    search: query.value,
  });
});

const matches = computed<Match[]>(() => {
  const term = query.value.toLocaleLowerCase();
  const pages: Match[] = links.value
    .filter((link) => link.key !== 'home')
    .map((link) => ({ label: link.title, to: link.to, icon: link.icon }));
  if (!term) return pages;
  if (auth.isAdmin) {
    for (const tab of ['users', 'products', 'orders', 'stock', 'categories']) {
      pages.push({
        label: t('navigation.admin') + ' · ' + t('management.' + tab),
        to: { name: 'Admin', query: { tab } },
        icon: Cog6ToothIcon,
      });
    }
  }
  return [
    ...products.value.map((product) => ({
      label: product.name,
      detail: product.b2b_sku || product.part_number || t('portal.product'),
      image: product.image_url,
      to: { name: 'ProductDetail', params: { id: product.id } },
      icon: CubeIcon,
    })),
    ...categories.categories
      .filter((category) => category.is_active && category.name.toLocaleLowerCase().includes(term))
      .slice(0, 3)
      .map((category) => ({
        label: category.name,
        detail: t('navigation.categories'),
        icon: Squares2X2Icon,
        to: { name: 'CategoryProducts', params: { categoryId: category.id } },
      })),
    ...pages.filter((page) => page.label.toLocaleLowerCase().includes(term)).slice(0, 3),
    {
      label: t('portal.viewResults', { query: query.value }),
      icon: MagnifyingGlassIcon,
      to: catalogTarget.value,
    },
    {
      label: t('portal.orderSearch', { query: query.value }),
      icon: ClipboardDocumentListIcon,
      to: { name: 'Orders', query: { search: query.value } },
    },
  ];
});

// Async results may move an option while a user is navigating with the keyboard.
watch(matches, (next, old) => {
  const previous = old[cursor.value];
  if (previous)
    cursor.value = next.findIndex(
      (item) => router.resolve(item.to).href === router.resolve(previous.to).href
    );
});
function move(step: number) {
  open.value = true;
  const length = matches.value.length;
  cursor.value =
    cursor.value < 0 ? (step === 1 ? 0 : length - 1) : (cursor.value + step + length) % length;
  void nextTick(() =>
    document.getElementById('suggestion-' + cursor.value)?.scrollIntoView({ block: 'nearest' })
  );
}
function leave() {
  open.value = false;
  field.value?.blur();
}
function submit() {
  const target = (open.value && matches.value[cursor.value]?.to) || catalogTarget.value;
  leave();
  void router.push(target);
}
function clear() {
  value.value = '';
  if ((route.name === 'Products' || route.name === 'CategoryProducts') && route.query.search) {
    void router.push({
      path: route.path,
      query: { ...route.query, search: undefined, page: undefined },
    });
  }
  field.value?.focus();
  open.value = true;
}
function escape() {
  if (open.value) open.value = false;
  else {
    syncRoute();
    field.value?.blur();
  }
}
</script>

<template>
  <form
    ref="form"
    role="search"
    :aria-label="t('portal.search')"
    class="relative"
    @submit.prevent="submit"
    @keydown.esc.stop.prevent="escape"
    @keydown.tab="open = false"
  >
    <div
      class="flex h-11 items-center gap-2 rounded-lg border border-primary-200 bg-secondary-50 pl-3 text-primary-600 transition-colors focus-within:border-primary-600 focus-within:bg-white focus-within:ring-2 focus-within:ring-primary-200"
    >
      <MagnifyingGlassIcon class="hidden size-5 shrink-0 lg:block" aria-hidden="true" />
      <input
        id="portal-search"
        ref="field"
        v-model="value"
        type="text"
        role="combobox"
        autocomplete="off"
        enterkeyhint="search"
        :placeholder="t(narrow ? 'portal.mobilePlaceholder' : 'portal.placeholder')"
        :aria-label="t('portal.placeholder')"
        aria-autocomplete="list"
        :aria-controls="open ? 'portal-suggestions' : undefined"
        :aria-expanded="open"
        aria-describedby="search-help"
        :aria-activedescendant="open && cursor >= 0 ? 'suggestion-' + cursor : undefined"
        class="min-w-0 flex-1 truncate bg-transparent py-2 text-base text-secondary-900 outline-none placeholder:text-secondary-500 focus-visible:outline-none! md:text-sm"
        maxlength="140"
        @focus="open = true"
        @click="open = true"
        @input="open = true"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
      />
      <span id="search-help" class="sr-only">{{ t('portal.searchHelp') }}</span>
      <button
        v-if="value"
        type="button"
        class="grid size-10 shrink-0 place-items-center rounded-md hover:text-primary-900"
        :aria-label="t('portal.clear')"
        @click="clear"
      >
        <XMarkIcon class="size-5" aria-hidden="true" />
      </button>
      <kbd
        v-else-if="!open"
        class="hidden rounded border border-secondary-200 bg-white px-1.5 py-0.5 text-xs text-secondary-500 xl:block"
        >/</kbd
      >
      <button
        type="submit"
        class="mr-1 grid h-9 min-w-10 shrink-0 place-items-center rounded-md bg-primary-700 px-2.5 text-sm font-medium text-white hover:bg-primary-800 lg:px-4"
        :aria-label="t('portal.search')"
      >
        <span class="hidden lg:block">{{ t('portal.search') }}</span>
        <MagnifyingGlassIcon class="size-5 lg:hidden" aria-hidden="true" />
      </button>
    </div>

    <div
      v-if="open"
      class="portal-popup left-0 w-full overflow-y-auto overscroll-contain p-1.5"
      style="max-height: min(33rem, calc(100dvh - 8.5rem))"
    >
      <p v-if="!query" class="px-3 py-2 text-xs font-semibold text-secondary-500">
        {{ t('portal.links') }}
      </p>
      <div role="status" aria-live="polite">
        <p v-if="status === 'searching'" class="px-3 py-2 text-sm text-secondary-600">
          {{ t('portal.searching') }}
        </p>
        <p v-else-if="status === 'failed'" class="px-3 py-2 text-sm text-secondary-600">
          {{ t('portal.searchError') }}
        </p>
        <p
          v-else-if="status === 'done' && !products.length"
          class="px-3 py-2 text-sm text-secondary-600"
        >
          {{ t('portal.nothing') }}
        </p>
      </div>
      <div id="portal-suggestions" role="listbox" :aria-label="t('portal.results')">
        <RouterLink
          v-for="(match, index) in matches"
          :id="'suggestion-' + index"
          :key="router.resolve(match.to).href"
          :to="match.to"
          :aria-selected="cursor === index"
          role="option"
          tabindex="-1"
          class="portal-option"
          :class="[
            cursor === index && 'bg-primary-100',
            query && index === matches.length - 2 && 'mt-1 border-t border-secondary-200',
          ]"
          @mousedown.prevent
          @click="leave"
        >
          <img
            v-if="match.image"
            :src="match.image"
            alt=""
            class="size-10 shrink-0 rounded-md object-contain"
            @error="($event.target as HTMLImageElement).hidden = true"
          />
          <component
            :is="match.icon"
            v-else
            class="size-5 shrink-0 text-primary-500"
            aria-hidden="true"
          />
          <div class="min-w-0 flex-1">
            <span class="block truncate">{{ match.label }}</span>
            <span v-if="match.detail" class="block truncate text-xs text-secondary-500">{{
              match.detail
            }}</span>
          </div>
          <ArrowUpRightIcon class="size-4 shrink-0 text-secondary-400" aria-hidden="true" />
        </RouterLink>
      </div>
    </div>
  </form>
</template>
