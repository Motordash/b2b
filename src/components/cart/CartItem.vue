<template>
  <div class="flex min-w-0 items-start gap-3 py-4 text-sm">
    <div
      class="grid size-14 shrink-0 place-items-center rounded-lg border border-secondary-200 bg-white sm:size-16"
    >
      <img
        v-if="imageUrl && !brokenImage"
        :src="imageUrl"
        alt=""
        class="size-full rounded-lg object-contain"
        @error="brokenImage = true"
      />
      <PhotoIcon v-else class="size-6 text-secondary-400" aria-hidden="true" />
    </div>
    <div class="min-w-0 flex-1">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0 [overflow-wrap:anywhere]">
          <h3 class="font-medium leading-5 text-secondary-900">{{ item.product.name }}</h3>
          <p
            v-if="item.product.b2b_sku || item.product.part_number"
            class="mt-0.5 text-xs text-secondary-600"
          >
            {{ $t('cart.sku', { sku: item.product.b2b_sku || item.product.part_number }) }}
          </p>
          <p class="mt-0.5 text-xs text-secondary-600">
            {{ formatPrice(item.price) }}
            {{ $t('cart.perPiece', { unit: item.product.unit || $t('accountUi.piece') }) }}
          </p>
        </div>
        <button
          type="button"
          :disabled="disabled"
          :aria-label="$t('accountUi.remove', { name: item.product.name })"
          class="-mr-2 -mt-2 grid size-10 shrink-0 place-items-center rounded-lg text-secondary-500 hover:bg-danger-50 hover:text-danger-700 disabled:opacity-40"
          @click="emit('removeItem', item.product_id)"
        >
          <TrashIcon aria-hidden="true" class="size-[18px]" />
        </button>
      </div>
      <div class="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div class="inline-flex items-center rounded-lg border border-secondary-300 bg-white">
          <button
            type="button"
            :disabled="disabled || item.quantity <= minimum"
            class="grid size-9 place-items-center rounded-l-lg text-primary-700 hover:bg-primary-50 disabled:opacity-30"
            :aria-label="$t('accountUi.decrease', { name: item.product.name })"
            @click="commit(item.quantity - 1)"
          >
            <MinusIcon aria-hidden="true" class="size-4" />
          </button>
          <input
            ref="quantityInput"
            :value="item.quantity"
            type="number"
            inputmode="numeric"
            :min="minimum"
            :max="maximum"
            class="h-9 w-12 border-x border-secondary-200 text-center text-base font-medium tabular-nums sm:text-sm"
            :disabled="disabled"
            :aria-label="$t('accountUi.quantity', { name: item.product.name })"
            @change="handleChange"
            @keydown.enter.prevent="quantityInput?.blur()"
            @keydown.esc.stop="restore"
          />
          <button
            type="button"
            :disabled="disabled || item.quantity >= maximum"
            class="grid size-9 place-items-center rounded-r-lg text-primary-700 hover:bg-primary-50 disabled:opacity-30"
            :aria-label="$t('accountUi.increase', { name: item.product.name })"
            @click="commit(item.quantity + 1)"
          >
            <PlusIcon aria-hidden="true" class="size-4" />
          </button>
        </div>
        <span class="whitespace-nowrap font-semibold tabular-nums text-secondary-900">
          {{ formatPrice(item.price * item.quantity) }}
        </span>
      </div>
      <p v-if="adjusted" role="status" class="mt-2 text-xs font-medium text-warning-800">
        {{ $t('accountUi.adjusted', { count: item.quantity }) }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { usePriceFormatter } from '@/utils/price';
import { computed, nextTick, ref, watch } from 'vue';
import { MinusIcon, PhotoIcon, PlusIcon, TrashIcon } from '@heroicons/vue/24/outline';
import type { CartItem } from '../../types';

const formatPrice = usePriceFormatter();
const props = defineProps<{ item: CartItem; disabled?: boolean }>();
const emit = defineEmits<{
  updateQuantity: [productId: string, quantity: number];
  removeItem: [productId: string];
}>();

const minimum = computed(() => props.item.product.min_order_quantity || 1);
const maximum = computed(() => props.item.product.max_order_quantity || 999);
const imageUrl = computed(() => props.item.product.image_url || props.item.product.images?.[0]);
const brokenImage = ref(false);
const quantityInput = ref<HTMLInputElement>();
const adjusted = ref(false);
watch(imageUrl, () => {
  brokenImage.value = false;
});
watch(
  () => props.item.quantity,
  () => {
    adjusted.value = false;
  }
);

function restore() {
  if (quantityInput.value) quantityInput.value.value = String(props.item.quantity);
}

// The store determines the accepted amount, even when the amount did not change.
async function commit(requested: number) {
  const amount = Math.min(Math.max(requested, minimum.value), maximum.value);
  if (amount !== props.item.quantity) emit('updateQuantity', props.item.product_id, amount);
  await nextTick();
  restore();
  adjusted.value = requested !== props.item.quantity;
}

function handleChange(event: Event) {
  const value = (event.target as HTMLInputElement).valueAsNumber;
  if (!Number.isSafeInteger(value) || value <= 0) {
    restore();
    adjusted.value = true;
    return;
  }
  void commit(value);
}
</script>

<style scoped>
input[type='number'] {
  appearance: textfield;
}
input::-webkit-inner-spin-button,
input::-webkit-outer-spin-button {
  appearance: none;
  margin: 0;
}
</style>
