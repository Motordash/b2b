<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useCartStore } from '../../stores/cart';
import { useCategoryStore } from '../../stores/categories';
import { useNotificationStore } from '../../stores/notifications';
import { CheckIcon, PhotoIcon, ShoppingCartIcon } from '@heroicons/vue/24/outline';
import { priceFormatter } from '@/utils/price';
import QuantityInput from './QuantityInput.vue';
import StockLabel from './StockLabel.vue';
import type { Product, CartItem } from '../../types';

interface Props {
  product: Product;
  list?: boolean;
  previousQuantity?: number;
}

const props = withDefaults(defineProps<Props>(), {
  list: false,
  previousQuantity: 0,
});

const emit = defineEmits<{
  addToCart: [product_id: string, quantity: number];
}>();

const cartStore = useCartStore();
const categoryStore = useCategoryStore();
const notificationStore = useNotificationStore();
const { t, locale } = useI18n();
const currency = computed(() => priceFormatter(locale.value));
const failedImage = ref('');
const inCart = computed(() => cartStore.getItemQuantity(props.product.id));
const unavailable = computed(() => !props.product.in_stock || !!props.product.coming_soon);

const minOrder = computed(() => props.product.min_order_quantity || 1);

// Get category name from category_id
const categoryName = computed(() => {
  if (!props.product.category_id) return null;
  const category = categoryStore.categories.find((cat) => cat.id === props.product.category_id);
  return category?.name;
});

const remainingCapacity = computed(() => cartStore.getRemainingQuantity(props.product));

const maxAddableQuantity = computed(() => {
  const remaining = remainingCapacity.value;
  if (!Number.isFinite(remaining)) {
    return props.product.max_order_quantity || 999;
  }
  return remaining;
});

const minSelectableQuantity = computed(() => {
  const max = maxAddableQuantity.value;
  if (max <= 0) return 0;
  return Math.min(minOrder.value, max);
});

const maxInputValue = computed(() => {
  const max = maxAddableQuantity.value;
  return Number.isFinite(max) ? max : props.product.max_order_quantity || 999;
});

const minInputValue = computed(() => {
  if (maxAddableQuantity.value <= 0) return 0;
  return minSelectableQuantity.value;
});

const quantity = ref(props.previousQuantity);
const isLoading = ref(false);

const validateQuantity = () => {
  const max = maxAddableQuantity.value;
  if (max <= 0) {
    quantity.value = 0;
    return;
  }

  const min = minSelectableQuantity.value;
  const clamped = Math.min(Math.max(quantity.value, min), max);
  quantity.value = clamped;
};

const addToCart = async () => {
  if (unavailable.value || maxAddableQuantity.value <= 0 || isLoading.value) return;

  isLoading.value = true;
  try {
    const cartItem: CartItem = {
      product_id: props.product.id,
      product: props.product,
      quantity: quantity.value,
      price: props.product.price,
      added_at: new Date(),
    };

    const result = await cartStore.addItem(cartItem);

    if (result.status === 'unavailable') {
      await notificationStore.warning(
        t('productDetail.outOfStock'),
        t('productDetail.onlyItemsAvailable', { count: 0 })
      );
      return;
    }

    if (result.status === 'partial' || result.status === 'adjusted') {
      await notificationStore.warning(
        t('productDetail.limitedByStock'),
        t('productDetail.onlyItemsAvailable', { count: result.appliedQuantity })
      );
    } else {
      await notificationStore.success(
        t('productDetail.addedToCart'),
        `${result.appliedQuantity} × ${cartItem.product.name}`,
        { duration: 3000 }
      );
    }

    // Emit for backwards compatibility with parent components that might listen
    emit('addToCart', props.product.id, result.appliedQuantity);

    quantity.value = minSelectableQuantity.value;
  } catch {
    await notificationStore.error(t('productDetail.addToCart'), t('common.messages.error'));
  } finally {
    isLoading.value = false;
  }
};

watch(
  () => [props.product, minSelectableQuantity.value, maxAddableQuantity.value],
  () => {
    if (maxAddableQuantity.value <= 0) {
      quantity.value = 0;
      return;
    }

    if (quantity.value === 0) {
      quantity.value = minSelectableQuantity.value;
      return;
    }

    validateQuantity();
  },
  { immediate: true }
);
</script>

<template>
  <article
    class="group flex min-w-0 rounded-xl border border-secondary-200 bg-white transition-colors hover:border-primary-300"
    :class="
      list
        ? 'flex-col gap-3 p-3 sm:p-4 lg:flex-row lg:items-center lg:gap-6'
        : 'h-full flex-col p-4'
    "
  >
    <RouterLink
      :to="{ name: 'ProductDetail', params: { id: product.id } }"
      class="flex min-w-0 flex-1 gap-3 rounded-lg"
      :class="list ? 'items-center sm:gap-5' : 'flex-col'"
    >
      <div
        class="grid shrink-0 place-items-center rounded-lg bg-white"
        :class="list ? 'size-20 sm:size-24' : 'h-44 w-full p-1'"
      >
        <img
          v-if="product.image_url && product.image_url !== failedImage"
          :src="product.image_url"
          alt=""
          class="h-full min-h-0 w-full object-contain"
          loading="lazy"
          decoding="async"
          @error="failedImage = product.image_url || ''"
        />
        <div v-else class="flex size-full items-center justify-center rounded-lg bg-secondary-50">
          <PhotoIcon aria-hidden="true" class="size-9 text-secondary-400" />
        </div>
      </div>
      <div class="flex min-w-0 flex-1 flex-col items-start gap-1.5">
        <div class="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span
            v-if="product.b2b_sku"
            class="break-all font-mono text-xs font-medium text-secondary-600"
          >
            <span class="sr-only">{{ $t('products.card.sku') }}</span> {{ product.b2b_sku }}
          </span>
          <StockLabel :product="product" />
        </div>
        <h3
          :title="product.name"
          class="line-clamp-2 text-base leading-snug font-semibold text-secondary-900 group-hover:text-primary-600 [overflow-wrap:anywhere]"
        >
          {{ product.name }}
        </h3>
        <p v-if="previousQuantity" class="text-sm font-medium text-primary-700">
          <slot name="previous" />
        </p>
        <p
          v-else-if="product.brand || categoryName || product.barcode"
          class="max-w-full truncate text-xs text-secondary-600"
        >
          {{ [product.brand, categoryName, product.barcode].filter(Boolean).join(' · ') }}
        </p>
      </div>
    </RouterLink>

    <div
      class="flex min-w-0 gap-3"
      :class="
        list ? 'flex-col sm:flex-row sm:items-center sm:justify-between lg:gap-6' : 'mt-4 flex-col'
      "
    >
      <div class="min-w-0" :class="list ? 'lg:w-48 lg:text-right' : ''">
        <div
          class="flex flex-wrap items-baseline gap-x-1.5 text-xs text-secondary-600"
          :class="{ 'lg:justify-end': list }"
        >
          <span class="text-xl font-semibold tracking-tight text-secondary-900 tabular-nums">{{
            currency.format(product.price)
          }}</span>
          <del
            v-if="product.original_price && product.original_price > product.price"
            class="tabular-nums"
            >{{ currency.format(product.original_price) }}</del
          >
          <span>{{
            $t('productDetail.per', {
              unit:
                !product.unit || product.unit === 'Nos' ? $t('productDetail.piece') : product.unit,
            })
          }}</span>
        </div>
        <div
          v-if="
            (product.min_order_quantity && product.min_order_quantity > 1) ||
            (inCart && maxAddableQuantity > 0)
          "
          class="mt-1 flex flex-wrap gap-x-3 text-xs text-secondary-600"
          :class="{ 'lg:justify-end': list }"
        >
          <span v-if="product.min_order_quantity && product.min_order_quantity > 1">{{
            $t('catalog.minimum', { count: product.min_order_quantity })
          }}</span>
          <span v-if="inCart && maxAddableQuantity > 0" class="font-medium text-success-700">{{
            $t('catalog.inCart', { count: inCart })
          }}</span>
        </div>
      </div>

      <div class="purchase" :class="list ? 'sm:w-[17rem]' : ''">
        <RouterLink
          v-if="unavailable"
          :to="{ name: 'ProductDetail', params: { id: product.id } }"
          class="flex min-h-11 items-center justify-center rounded-lg border border-secondary-300 px-3 text-sm font-semibold text-primary-700 hover:bg-primary-50"
        >
          {{ $t('catalog.viewProduct') }}
        </RouterLink>
        <p
          v-else-if="inCart && maxAddableQuantity <= 0"
          class="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-success-50 px-2 text-center text-sm font-medium text-success-700"
          role="status"
        >
          <CheckIcon class="size-5 shrink-0" aria-hidden="true" />
          {{ $t('catalog.inCart', { count: inCart }) }}
        </p>
        <div v-else class="flex items-center gap-2">
          <QuantityInput
            v-model="quantity"
            :label="product.name"
            :min="minInputValue"
            :max="maxInputValue"
            :disabled="isLoading || maxAddableQuantity <= 0"
          />
          <button
            type="button"
            :disabled="isLoading || maxAddableQuantity <= 0"
            :aria-label="$t('catalog.addProduct', { name: product.name })"
            :title="$t('products.card.addToCart')"
            class="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-primary-700 px-2 py-1.5 text-sm font-semibold text-white transition-colors enabled:hover:bg-primary-800 disabled:bg-primary-100 disabled:text-primary-700"
            @click="addToCart"
          >
            <ShoppingCartIcon aria-hidden="true" class="add-icon size-5 shrink-0" />
            <span class="add-label">{{
              isLoading ? $t('products.card.adding') : $t('catalog.add')
            }}</span>
          </button>
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
.purchase {
  container-type: inline-size;
}
@container (14.5rem <= width < 16.5rem) {
  .add-icon {
    display: none;
  }
}
@container (width < 14.5rem) {
  .add-label {
    display: none;
  }
}
</style>
