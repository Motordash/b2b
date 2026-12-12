<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MinusIcon, PlusIcon, PhotoIcon, XMarkIcon, CheckIcon } from '@heroicons/vue/20/solid';
import type { ProductWithRelations } from '@/types/product';
import { useCartStore } from '@/stores/cart';
import { usePriceFormatter } from '@/utils/price';
import { issue, type Entry } from './quickOrder';
import StockLabel from './StockLabel.vue';
import ImageGallery from '../ImageGallery.vue';

const props = defineProps<{
  products: ProductWithRelations[];
  draft: Map<string, Entry>;
  reviewing: boolean;
}>();
const emit = defineEmits<{ edit: [product: ProductWithRelations, input: string] }>();
const cart = useCartStore();
const format = usePriceFormatter();
const { t } = useI18n();

function galleryImages(product: ProductWithRelations) {
  return [product.image_url, ...(product.images || [])].filter((src): src is string => !!src);
}
const list = ref<HTMLElement>();
const rows = computed(() =>
  props.products.map((product) => {
    const input = props.draft.get(product.id)?.input ?? '';
    const limits = cart.orderBounds(product);
    const problem = issue(input, limits);
    const quantity = Number(input);
    const images = galleryImages(product);
    return {
      product,
      input,
      ...limits,
      quantity,
      images,
      inCart: cart.getItemQuantity(product.id),
      error: problem ? t('quick.' + problem, limits) : '',
      disabled: limits.max < limits.min,
      plus: !Number.isSafeInteger(quantity) || quantity <= 0 ? limits.min : quantity + 1,
      minus: !Number.isSafeInteger(quantity) || quantity <= limits.min ? 0 : quantity - 1,
    };
  })
);
function change(product: ProductWithRelations, event: Event) {
  const field = event.target as HTMLInputElement;
  if (event.type === 'input' && props.reviewing && !field.value) return;
  if (event.type === 'input' || !field.value) emit('edit', product, field.value);
  if (/^0+$/.test(field.value)) field.value = '';
}
function advance(event: KeyboardEvent) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || !list.value) return;
  const inputs = Array.from(list.value.querySelectorAll<HTMLInputElement>('input:not(:disabled)'));
  const next = inputs[inputs.indexOf(event.target as HTMLInputElement) + (event.shiftKey ? -1 : 1)];
  if (next) {
    event.preventDefault();
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
  } else if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
}
</script>

<template>
  <div
    ref="list"
    class="overflow-hidden rounded-xl border border-secondary-200 bg-white text-sm tabular-nums"
  >
    <div class="order-grid heading" aria-hidden="true">
      <span>{{ t('quick.item') }}</span>
      <span>{{ t('quick.stock') }}</span>
      <span class="text-right"
        >{{ t('quick.price') }} <span class="font-normal">({{ t('quick.exVat') }})</span></span
      >
      <span class="text-center">{{ t('productDetail.quantity') }}</span>
      <span class="text-right">{{ t('orders.subtotal') }}</span>
    </div>
    <article
      v-for="row in rows"
      :key="row.product.id"
      class="order-grid order-line"
      :class="{
        selected: row.input && !row.error,
        invalid: row.error,
      }"
    >
      <div class="details flex min-w-0 items-center gap-3">
        <ImageGallery
          v-if="row.images.length"
          :images="row.images"
          :alt="row.product.name"
          compact
        />
        <div v-else class="grid size-12 shrink-0 place-items-center rounded-lg bg-secondary-50">
          <PhotoIcon class="size-6 text-secondary-300" aria-hidden="true" />
        </div>
        <div class="grid min-w-0 gap-1">
          <RouterLink
            :to="{ name: 'ProductDetail', params: { id: row.product.id } }"
            class="w-fit font-semibold leading-snug text-secondary-900 [overflow-wrap:anywhere] hover:text-primary-600 hover:underline"
            >{{ row.product.name }}</RouterLink
          >
          <div
            class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-secondary-600 [overflow-wrap:anywhere]"
          >
            <span class="font-mono">{{ row.product.b2b_sku || row.product.part_number }}</span>
            <span
              v-if="row.inCart"
              class="inline-flex items-center gap-1 font-medium text-primary-700"
            >
              <CheckIcon aria-hidden="true" class="size-3.5" />{{
                t('catalog.inCart', { count: row.inCart })
              }}
            </span>
          </div>
        </div>
        <button
          v-if="reviewing"
          type="button"
          class="ml-auto grid size-9 shrink-0 place-items-center rounded-lg text-secondary-500 hover:bg-danger-50 hover:text-danger-700"
          :aria-label="t('quick.remove', { name: row.product.name })"
          @click="emit('edit', row.product, '')"
        >
          <XMarkIcon aria-hidden="true" class="size-4" />
        </button>
      </div>
      <div class="stock min-w-0">
        <span v-if="row.disabled && row.max > 0" class="text-xs font-medium text-secondary-600">{{
          t('quick.unavailable')
        }}</span>
        <StockLabel v-else :product="row.product" />
        <div v-if="row.min > 1 && !row.disabled" class="text-xs text-secondary-600">
          {{ t('quick.minimum', { min: row.min }) }}
        </div>
      </div>
      <div class="price font-semibold text-secondary-900">
        <del
          v-if="row.product.original_price && row.product.original_price > row.product.price"
          class="block text-xs font-normal text-secondary-500"
          >{{ format(row.product.original_price) }}</del
        >
        {{ format(row.product.price) }}
        <span class="text-xs font-normal text-secondary-500 md:hidden">{{ t('quick.each') }}</span>
      </div>
      <div class="amount">
        <div
          v-if="!row.disabled || row.input"
          class="stepper"
          :class="row.error ? 'border-danger-400' : 'border-secondary-300'"
        >
          <button
            type="button"
            :disabled="!row.input"
            :aria-label="t('catalog.decrease', { name: row.product.name })"
            @click="emit('edit', row.product, String(row.minus))"
          >
            <MinusIcon class="size-4" aria-hidden="true" />
          </button>
          <input
            type="text"
            inputmode="numeric"
            autocomplete="off"
            enterkeyhint="next"
            placeholder="0"
            :value="row.input"
            :aria-label="t('catalog.quantityFor', { name: row.product.name })"
            :aria-invalid="!!row.error"
            :aria-describedby="row.error ? 'problem-' + row.product.id : undefined"
            @focus="($event.target as HTMLInputElement).select()"
            @input="change(row.product, $event)"
            @blur="change(row.product, $event)"
            @keydown.enter="advance"
            @keydown.tab="advance"
          />
          <button
            type="button"
            :disabled="row.disabled || row.plus > row.max"
            :aria-label="t('catalog.increase', { name: row.product.name })"
            @click="emit('edit', row.product, String(row.plus))"
          >
            <PlusIcon class="size-4" aria-hidden="true" />
          </button>
        </div>
        <span v-else-if="row.inCart" class="text-xs font-medium text-primary-700">{{
          t('quick.limit')
        }}</span>
        <span v-else class="text-secondary-400">—</span>
      </div>
      <div
        class="sum font-semibold"
        :class="row.input && !row.error ? 'text-primary-800' : 'text-secondary-400'"
      >
        {{
          row.input && !row.error
            ? format((Math.round(row.product.price * 100) * row.quantity) / 100)
            : '—'
        }}
      </div>
      <div
        v-if="row.error"
        :id="'problem-' + row.product.id"
        class="col-span-full flex items-center justify-end gap-3 text-xs font-medium text-danger-700"
        role="alert"
      >
        {{ row.error }}
        <button class="min-h-8 underline underline-offset-2" @click="emit('edit', row.product, '')">
          {{ t('quick.reset') }}
        </button>
      </div>
    </article>
  </div>
</template>

<style scoped>
@reference '../../style.css';
.order-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 9rem 9rem 9rem 7rem;
  align-items: center;
  gap: 0.375rem 1.25rem;
  padding: 0.7rem 1.125rem;
}
.heading {
  @apply bg-secondary-50 text-xs font-medium text-secondary-600;
}
.order-line {
  @apply border-t border-secondary-200 hover:bg-secondary-50;
}
.order-line.selected {
  @apply bg-teal-50/60 shadow-[inset_3px_0_0_var(--color-teal-600)];
}
.order-line.invalid {
  @apply bg-danger-50;
}
.price,
.sum {
  text-align: right;
}
.amount {
  text-align: center;
}
.stepper {
  @apply grid grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-stretch rounded-lg border bg-white focus-within:ring-2 focus-within:ring-primary-400;
}
.stepper button {
  @apply grid min-h-10 place-items-center rounded-lg text-primary-700 enabled:hover:bg-primary-50 disabled:text-secondary-300;
}
.stepper input {
  @apply w-full min-w-0 text-center text-base font-semibold text-secondary-900 placeholder:text-secondary-400;
  scroll-margin-block: 9rem 8rem;
}
@media (max-width: 1023px) {
  .order-grid {
    grid-template-columns: minmax(0, 1fr) 7.5rem 6rem 8.5rem 6rem;
    column-gap: 0.7rem;
    padding-inline: 0.875rem;
  }
}
@media (max-width: 767px) {
  .heading {
    display: none;
  }
  .order-line {
    grid-template-columns: minmax(0, 1fr) 9.5rem;
    gap: 0.625rem;
    padding: 0.875rem;
  }
  .order-line:first-of-type {
    border-top: 0;
  }
  .details {
    grid-column: span 2;
  }
  .price {
    text-align: left;
    grid-row: 3;
    grid-column: 1;
  }
  .amount {
    grid-column: 2;
    grid-row: 2 / span 2;
  }
  .stepper {
    grid-template-columns: 2.75rem minmax(0, 1fr) 2.75rem;
  }
  .stepper button {
    min-height: 2.75rem;
  }
  .sum {
    grid-column: 2;
    grid-row: 4;
  }
  .sum.text-secondary-400 {
    display: none;
  }
}
@media (max-width: 370px) {
  .order-line {
    grid-template-columns: minmax(0, 1fr) 8.5rem;
  }
}
</style>
