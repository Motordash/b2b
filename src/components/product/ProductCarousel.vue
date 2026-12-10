<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useResizeObserver } from '@vueuse/core';
import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/vue/24/outline';
import { useAuthStore } from '@/stores/auth';
import type { ProductListResponse, ProductWithRelations } from '@/types/product';
import ProductCard from './ProductCard.vue';

const auth = useAuthStore();
const products = shallowRef<ProductWithRelations[]>([]);
const rail = ref<HTMLElement>();
const left = ref(false);
const right = ref(false);
const loading = ref(true);
const failed = ref(false);
const controller = new AbortController();

async function load() {
  loading.value = true;
  failed.value = false;
  try {
    const url = (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(
      /\/$/,
      ''
    );
    const response = await auth.authenticatedFetch(url + '/api/products?limit=8&offset=0', {
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Catalogue request failed');
    const data: ProductListResponse = await response.json();
    if (!Array.isArray(data.products)) throw new Error('Invalid catalogue response');
    products.value = data.products;
  } catch {
    failed.value = !controller.signal.aborted;
  } finally {
    loading.value = false;
  }
}

function updateArrows() {
  const el = rail.value;
  left.value = !!el && el.scrollLeft > 1;
  right.value = !!el && el.scrollWidth > el.clientWidth + el.scrollLeft + 1;
}

function scroll(direction: number) {
  const el = rail.value;
  if (!el) return;
  el.scrollBy({
    left: direction * el.clientWidth,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
}

useResizeObserver(rail, updateArrows);
watch(products, () => nextTick(updateArrows));
onMounted(load);
onBeforeUnmount(() => controller.abort());
</script>

<template>
  <section
    v-if="loading || failed || products.length"
    aria-labelledby="catalog-preview"
    :aria-busy="loading"
  >
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 id="catalog-preview" class="text-lg font-semibold tracking-tight">
        {{ $t('navigation.products') }}
      </h2>
      <div class="flex items-center gap-3">
        <RouterLink to="/products" class="portal-link"
          >{{ $t('portal.allProducts') }} <ArrowRightIcon class="size-4" aria-hidden="true"
        /></RouterLink>
        <div v-if="left || right" class="hidden gap-1 sm:flex">
          <button
            type="button"
            class="rail-arrow"
            :aria-label="$t('portal.previous')"
            :disabled="!left"
            @click="scroll(-1)"
          >
            <ChevronLeftIcon class="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="rail-arrow"
            :aria-label="$t('portal.next')"
            :disabled="!right"
            @click="scroll(1)"
          >
            <ChevronRightIcon class="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="failed"
      role="alert"
      class="rounded-xl border border-secondary-200 bg-white p-5 text-sm"
    >
      {{ $t('products.fetchError') }}
      <button type="button" class="ml-2 font-semibold underline" @click="load">
        {{ $t('portal.retry') }}
      </button>
    </div>
    <div
      v-else-if="loading"
      class="grid auto-cols-[80%] grid-flow-col gap-4 overflow-hidden sm:auto-cols-[48%] lg:auto-cols-[32%] xl:auto-cols-[24%]"
      role="status"
    >
      <span class="sr-only">{{ $t('products.header.loading') }}</span>
      <div
        v-for="i in 4"
        :key="i"
        class="h-80 animate-pulse rounded-xl border border-secondary-200 bg-white"
      ></div>
    </div>
    <ProductCard v-else-if="products.length === 1 && products[0]" :product="products[0]" list />
    <div
      v-else
      ref="rail"
      class="catalog-rail relative grid snap-x snap-mandatory grid-flow-col gap-4 overflow-x-auto overscroll-x-contain pb-1"
      @scroll.passive="updateArrows"
    >
      <ProductCard
        v-for="product in products"
        :key="product.id"
        :product="product"
        class="snap-start"
      />
    </div>
  </section>
</template>

<style scoped>
.catalog-rail {
  grid-auto-columns: min(85%, 21rem);
  scrollbar-width: thin;
}
@media (min-width: 36rem) {
  .catalog-rail {
    grid-auto-columns: calc((100% - 1rem) / 2);
  }
}
@media (min-width: 64rem) {
  .catalog-rail {
    grid-auto-columns: calc((100% - 2rem) / 3);
  }
}
@media (min-width: 80rem) {
  .catalog-rail {
    grid-auto-columns: calc((100% - 3rem) / 4);
  }
}
.rail-arrow {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  color: var(--color-primary-700);
  border: 1px solid var(--color-secondary-200);
  background: white;
  border-radius: 0.5rem;
}
.rail-arrow:enabled:hover {
  border-color: var(--color-primary-400);
}
.rail-arrow:disabled {
  opacity: 0.45;
}
</style>
