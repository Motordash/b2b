<template>
  <div class="text-sm">
    <h3 class="sr-only">{{ $t('cart.summaryTitle') }}</h3>
    <dl class="space-y-1.5 tabular-nums text-secondary-600">
      <div class="flex justify-between gap-3">
        <dt>{{ $t('cart.items', { count: item_count }) }}</dt>
        <dd class="font-medium text-secondary-900">{{ formatPrice(subtotal) }}</dd>
      </div>
      <template v-if="!nativeCheckout">
        <div class="flex justify-between gap-3">
          <dt>{{ $t('cart.shipping') }}</dt>
          <dd
            :class="
              shipping_cost === 0 ? 'font-medium text-success-700' : 'font-medium text-secondary-900'
            "
          >
            <template v-if="shipping_cost === 0">{{ $t('cart.free') }}</template>
            <template v-else>{{ formatPrice(shipping_cost) }}</template>
          </dd>
        </div>
        <div v-if="should_show_vat" class="flex justify-between gap-3">
          <dt>{{ $t('cart.vat') }}</dt>
          <dd class="font-medium text-secondary-900">{{ formatPrice(tax) }}</dd>
        </div>
        <div
          class="mt-3 flex justify-between gap-3 border-t border-secondary-200 pt-3 text-base font-semibold text-secondary-900"
        >
          <dt>{{ $t('cart.total') }}</dt>
          <dd aria-live="polite">{{ formatPrice(grand_total) }}</dd>
        </div>
      </template>
    </dl>
    <p class="mt-1 text-xs leading-5 text-secondary-600">
      {{
        $t(
          nativeCheckout
            ? 'checkout.quote.atCheckout'
            : should_show_vat
              ? 'cart.vatInfo'
              : 'cart.vatExempt'
        )
      }}
    </p>
    <button
      :disabled="item_count === 0 || isLoading"
      class="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary-700 px-3 py-2.5 font-semibold text-white hover:bg-primary-800 disabled:opacity-60"
      @click="proceedToCheckout"
    >
      {{ $t(isLoading ? 'cart.processing' : 'cart.checkout') }}
      <ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
    </button>
    <div class="mt-1 flex flex-wrap items-center justify-between gap-x-2">
      <button
        class="min-h-10 font-medium text-primary-700 hover:underline"
        @click="continueShopping"
      >
        {{ $t('cart.continueShopping') }}
      </button>
      <button
        v-if="item_count > 0"
        :disabled="isLoading"
        class="min-h-10 text-secondary-600 hover:text-danger-700 hover:underline disabled:opacity-60"
        @click="clearCart"
      >
        {{ $t('cart.clearCart') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { usePriceFormatter } from '@/utils/price';
import { ArrowRightIcon } from '@heroicons/vue/24/outline';
import { ref, computed } from 'vue';
import { useCartStore } from '../../stores/cart';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();

const emit = defineEmits<{
  close: [];
}>();

const cartStore = useCartStore();
const router = useRouter();
const isLoading = ref(false);
const nativeCheckout = import.meta.env.VITE_ERP_CATALOG_ENABLED === 'true';

// Computed properties from cart store
const item_count = computed(() => cartStore.item_count);
const subtotal = computed(() => cartStore.subtotal);
const shipping_cost = computed(() => cartStore.shipping_cost);
const tax = computed(() => cartStore.tax);
const grand_total = computed(() => cartStore.grand_total);
const should_show_vat = computed(() => cartStore.should_show_vat);

const formatPrice = usePriceFormatter();

const proceedToCheckout = async () => {
  if (item_count.value === 0) return;

  isLoading.value = true;
  try {
    emit('close');
    await router.push('/checkout');
  } catch (error) {
    console.error('Checkout error:', error);
  } finally {
    isLoading.value = false;
  }
};

const continueShopping = () => {
  emit('close');
  router.push('/products');
};

const clearCart = () => {
  if (confirm(t('cart.clearCartConfirm'))) {
    cartStore.clearCart();
  }
};
</script>
