<script setup lang="ts">
import { MinusIcon, PlusIcon } from '@heroicons/vue/20/solid';

const props = defineProps<{ min: number; max: number; label: string; disabled?: boolean }>();
const quantity = defineModel<number>({ required: true });

// While typing, an empty field or partial number is not a cart quantity.
function edit(event: Event) {
  const input = event.target as HTMLInputElement;
  if (Number.isInteger(input.valueAsNumber) && input.validity.valid)
    quantity.value = input.valueAsNumber;
}

function finish(event: Event) {
  const input = event.target as HTMLInputElement;
  if (Number.isInteger(input.valueAsNumber)) {
    quantity.value = Math.min(props.max, Math.max(props.min, input.valueAsNumber));
  }
  input.value = String(quantity.value);
}
</script>

<template>
  <div
    class="inline-flex h-11 shrink-0 items-stretch rounded-lg border border-secondary-300 bg-white"
  >
    <button
      type="button"
      :aria-label="$t('catalog.decrease', { name: label })"
      :disabled="disabled || quantity <= min"
      class="step rounded-l-lg"
      @click="quantity--"
    >
      <MinusIcon aria-hidden="true" class="size-4" />
    </button>
    <input
      type="number"
      inputmode="numeric"
      :aria-label="$t('catalog.quantityFor', { name: label })"
      :value="quantity"
      :min="min"
      :max="max"
      step="1"
      :disabled="disabled"
      class="w-11 min-w-0 text-center text-base font-semibold tabular-nums text-secondary-900 disabled:text-secondary-500"
      @focus="($event.target as HTMLInputElement).select()"
      @input="edit"
      @blur="finish"
      @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
    />
    <button
      type="button"
      :aria-label="$t('catalog.increase', { name: label })"
      :disabled="disabled || quantity >= max"
      class="step rounded-r-lg"
      @click="quantity++"
    >
      <PlusIcon aria-hidden="true" class="size-4" />
    </button>
  </div>
</template>

<style scoped>
@reference '../../style.css';
.step {
  @apply flex w-9 items-center justify-center text-primary-800 enabled:hover:bg-primary-50 disabled:text-secondary-300;
}
input {
  appearance: textfield;
}
input::-webkit-inner-spin-button,
input::-webkit-outer-spin-button {
  appearance: none;
  margin: 0;
}
</style>
