<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { ProductWithRelations, ProductSpecificationDisplay } from '../../types/product';

const props = defineProps<{
  product: ProductWithRelations;
  specifications?: ProductSpecificationDisplay[];
}>();
const { t, n } = useI18n();
const details = computed(() => {
  const item = props.product;
  const rows: { key: string; value: string }[] = [];
  function add(label: string, value: string) {
    rows.push({ key: t('products.info.labels.' + label), value });
  }
  if (item.brand) add('brand', item.brand);
  if (item.weight != null) add('weight', n(item.weight, { maximumFractionDigits: 6 }) + ' kg');
  if (item.unit) add('unit', item.unit === 'Nos' ? t('productDetail.piece') : item.unit);
  if (item.dimensions) {
    const { length, width, height, unit } = item.dimensions;
    add('dimensions', [length, width, height].join(' × ') + ' ' + (unit || 'cm'));
  }
  if (item.min_order_quantity) add('minOrder', String(item.min_order_quantity));
  if (item.max_order_quantity) add('maxOrder', String(item.max_order_quantity));
  return [...rows, ...(props.specifications || [])];
});
</script>

<template>
  <section
    v-if="details.length"
    class="min-w-0 rounded-xl border border-secondary-200 bg-white p-5 sm:p-6"
  >
    <h2 class="mb-3 text-lg font-semibold text-secondary-900">
      {{ t('products.info.tabs.specifications') }}
    </h2>
    <dl class="divide-y divide-secondary-100 text-sm [overflow-wrap:anywhere]">
      <div
        v-for="(row, index) in details"
        :key="index"
        class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5"
      >
        <dt class="text-secondary-600">{{ row.key }}</dt>
        <dd class="font-medium text-secondary-900">{{ row.value }}</dd>
      </div>
    </dl>
  </section>
</template>
