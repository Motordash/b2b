<script setup lang="ts">
import type { Product } from '../../types/product';
defineProps<{ product: Product }>();
</script>

<template>
  <span
    class="inline-flex w-fit max-w-full items-center gap-1.5 text-xs font-semibold"
    :class="
      product.coming_soon
        ? 'text-secondary-600'
        : !product.in_stock
          ? 'text-danger-700'
          : product.stock && product.stock < 2
            ? 'text-warning-700'
            : 'text-success-700'
    "
  >
    <span class="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true"></span>
    <template v-if="product.coming_soon">{{ $t('productDetail.comingSoon') }}</template>
    <template v-else-if="!product.in_stock">{{ $t('catalog.outOfStock') }}</template>
    <template v-else-if="product.stock && product.stock < 2">{{
      $t('catalog.lowStock', { count: product.stock })
    }}</template>
    <template v-else>{{ $t('catalog.inStock') }}</template>
  </span>
</template>
