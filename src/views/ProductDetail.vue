<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue';
import {
  ArrowLeftIcon,
  CheckIcon,
  ExclamationCircleIcon,
  ShoppingCartIcon,
} from '@heroicons/vue/24/outline';
import { priceFormatter } from '@/utils/price';
import QuantityInput from '../components/product/QuantityInput.vue';
import { rememberView } from '@/components/product/history';
import StockLabel from '../components/product/StockLabel.vue';
import { useRoute, useRouter } from 'vue-router';
import { useProductStore } from '../stores/products';
import { useAuthStore } from '../stores/auth';
import { useCartStore } from '../stores/cart';
import { useNotificationStore } from '../stores/notifications';
import { useI18n } from 'vue-i18n';
import ProductDescription from '../components/product/ProductDescription';
import ImageGallery from '../components/ImageGallery.vue';
import ProductInfoCard from '../components/product/ProductInfoCard.vue';
import type { ProductWithRelations } from '../types/product';
import type { CartItem } from '../types';

const route = useRoute();
const router = useRouter();
const productStore = useProductStore();
const authStore = useAuthStore();
const cartStore = useCartStore();
const notificationStore = useNotificationStore();
const { t, locale } = useI18n();
const currency = computed(() => priceFormatter(locale.value));
const previous = router.options.history.state.back;
const fromHome = previous === '/';
const fromCatalog =
  typeof previous === 'string' && /^\/products(?:\/category\/[^/?#]+)?(?:[?#]|$)/.test(previous);
const failed = ref(false);
const inCart = computed(() => (product.value ? cartStore.getItemQuantity(product.value.id) : 0));

function back() {
  if (fromCatalog || fromHome) router.back();
  else void router.push({ name: 'Products' });
}
let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
onBeforeUnmount(() => {
  disposed = true;
  clearTimeout(feedbackTimer);
});

const product = ref<ProductWithRelations | null>(null);
const isLoading = ref(true);
const isAddingToCart = ref(false);
const addedToCartRecently = ref(false);
const quantity = ref(0);

const canOrder = computed(() => {
  return authStore.isAuthenticated && (authStore.isVerified || authStore.isAdmin);
});

const productImages = computed(() => {
  if (!product.value) return [];

  const images = [];
  if (product.value.image_url) {
    images.push(product.value.image_url);
  }
  if (product.value.images && product.value.images.length > 0) {
    images.push(...product.value.images.filter((img) => img !== product.value!.image_url));
  }

  return images;
});

const minOrder = computed(() => product.value?.min_order_quantity || 1);

const rawRemainingCapacity = computed(() => {
  if (!product.value) return 0;
  return cartStore.getRemainingQuantity(product.value);
});

const maxAddableQuantity = computed(() => {
  if (!product.value) return 0;
  const remaining = rawRemainingCapacity.value;
  if (!Number.isFinite(remaining)) {
    return product.value.max_order_quantity || 999;
  }
  return Math.max(0, remaining);
});

const minSelectableQuantity = computed(() => {
  const max = maxAddableQuantity.value;
  if (max <= 0) return 0;
  return Math.min(minOrder.value, max);
});

const inputMaxValue = computed(() => maxAddableQuantity.value);

const inputMinValue = computed(() => {
  if (maxAddableQuantity.value <= 0) return 0;
  return minSelectableQuantity.value;
});

const canAddMore = computed(() => {
  return (
    !!product.value &&
    !product.value.coming_soon &&
    product.value.in_stock &&
    maxAddableQuantity.value > 0
  );
});

const validateQuantity = () => {
  if (!product.value) return;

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
  if (!product.value || !canAddMore.value || !canOrder.value || isAddingToCart.value) return;

  isAddingToCart.value = true;
  addedToCartRecently.value = false;

  try {
    const cartItem: CartItem = {
      product_id: product.value.id,
      product: product.value,
      quantity: quantity.value,
      price: product.value.price,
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

    addedToCartRecently.value = true;

    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      addedToCartRecently.value = false;
    }, 5000);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : t('common.messages.error');
    await notificationStore.error(t('productDetail.addToCart'), errorMessage);
  } finally {
    isAddingToCart.value = false;

    quantity.value = minSelectableQuantity.value;
  }
};

watch(
  () => [
    product.value ? product.value.id : null,
    minSelectableQuantity.value,
    maxAddableQuantity.value,
  ],
  () => {
    if (!product.value) {
      quantity.value = 0;
      return;
    }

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

const account = authStore.user?.id;
function recordView(id: string, result: ProductWithRelations | null) {
  if (account && authStore.isCustomer && result?.id === id) rememberView(account, id);
}

async function loadProduct() {
  const id = route.params.id;
  if (typeof id !== 'string' || !id) return;
  failed.value = false;
  isLoading.value = true;
  try {
    const result = await productStore.getProductById(encodeURIComponent(id));
    if (disposed || account !== authStore.user?.id) return;
    product.value = result;
    recordView(id, result);
    failed.value = !result && Boolean(productStore.error);
    if (result) quantity.value = result.min_order_quantity || 1;
  } catch {
    product.value = null;
    failed.value = true;
  } finally {
    isLoading.value = false;
  }
}

onMounted(loadProduct);
</script>

<template>
  <div class="space-y-5">
    <button
      type="button"
      class="inline-flex min-h-10 items-center gap-2 rounded-lg text-sm font-medium text-primary-700 hover:text-primary-900 hover:underline"
      @click="back"
    >
      <ArrowLeftIcon class="size-4" aria-hidden="true" />
      {{
        fromHome
          ? t('portal.backHome')
          : fromCatalog
            ? t('catalog.backToResults')
            : t('catalog.back')
      }}
    </button>

    <div
      v-if="isLoading"
      role="status"
      class="flex min-h-64 items-center justify-center gap-3 text-sm text-secondary-600"
    >
      <span
        aria-hidden="true"
        class="size-5 animate-spin rounded-full border-2 border-secondary-200 border-t-primary-700"
      ></span>
      {{ t('products.detail.loading') }}
    </div>
    <div
      v-else-if="!product"
      role="alert"
      class="rounded-xl border border-secondary-200 bg-white px-5 py-14 text-center"
    >
      <ExclamationCircleIcon aria-hidden="true" class="mx-auto mb-3 size-9 text-primary-500" />
      <h1 class="text-xl font-semibold tracking-tight text-secondary-900">
        {{ failed ? t('catalog.detailError') : t('catalog.notFound') }}
      </h1>
      <p v-if="!failed" class="mt-1 text-sm text-secondary-600">
        {{ t('productDetail.productNotFoundMessage') }}
      </p>
      <button
        type="button"
        class="mt-5 rounded-lg bg-primary-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-800"
        @click="failed ? loadProduct() : back()"
      >
        {{ failed ? t('portal.retry') : t('catalog.back') }}
      </button>
    </div>

    <template v-else>
      <div class="grid items-start gap-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:gap-6">
        <ImageGallery :images="productImages" :alt="product.name" />
        <div
          class="min-w-0 space-y-5 rounded-xl border border-secondary-200 bg-white p-5 sm:p-6 xl:p-8"
        >
          <div class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span
                v-if="product.brand"
                class="text-sm font-medium text-secondary-600 [overflow-wrap:anywhere]"
                >{{ product.brand }}</span
              >
              <StockLabel :product="product" />
            </div>
            <h1
              class="text-2xl font-semibold tracking-tight text-secondary-900 [overflow-wrap:anywhere] sm:text-3xl"
            >
              {{ product.name }}
            </h1>
            <div
              class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-secondary-600 [overflow-wrap:anywhere]"
            >
              <span v-if="product.b2b_sku">{{
                t('productDetail.sku', { sku: product.b2b_sku })
              }}</span>
              <span v-if="product.barcode">{{
                t('productDetail.barcode', { barcode: product.barcode })
              }}</span>
              <span v-if="product.part_number">{{
                t('productDetail.partNumber', { partNumber: product.part_number })
              }}</span>
            </div>
          </div>

          <div
            class="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-secondary-200 pt-5 text-sm text-secondary-600"
          >
            <span class="text-3xl font-semibold tracking-tight text-primary-800 tabular-nums">{{
              currency.format(product.price)
            }}</span>
            <template v-if="product.original_price && product.original_price > product.price">
              <del class="tabular-nums">{{ currency.format(product.original_price) }}</del>
              <span class="rounded-md bg-danger-50 px-2 py-0.5 font-medium text-danger-700">
                −{{
                  Math.round(
                    ((product.original_price - product.price) / product.original_price) * 100
                  )
                }}%
              </span>
            </template>
            {{
              t('productDetail.per', {
                unit:
                  !product.unit || product.unit === 'Nos' ? t('productDetail.piece') : product.unit,
              })
            }}
          </div>

          <div v-if="canAddMore" class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p class="mb-2 text-sm font-medium text-secondary-700">
                {{ t('productDetail.quantity') }}
              </p>
              <QuantityInput
                v-model="quantity"
                :min="inputMinValue"
                :max="inputMaxValue"
                :label="product.name"
                :disabled="isAddingToCart"
              />
            </div>
            <div class="space-y-1 text-sm text-secondary-600">
              <p v-if="minOrder > 1">{{ t('catalog.minimum', { count: minOrder }) }}</p>
              <p v-if="Number.isFinite(rawRemainingCapacity)">
                {{ t('catalog.available', { count: maxAddableQuantity }) }}
              </p>
              <p v-if="inCart" class="font-medium text-primary-700">
                {{ t('catalog.inCart', { count: inCart }) }}
              </p>
            </div>
          </div>

          <div class="space-y-3">
            <p
              v-if="canAddMore"
              class="flex flex-wrap items-baseline justify-between gap-2 text-sm text-secondary-600"
            >
              {{ t('productDetail.totalPrice') }}
              <strong class="text-xl font-semibold text-secondary-900 tabular-nums">{{
                currency.format(product.price * quantity)
              }}</strong>
            </p>
            <button
              type="button"
              :disabled="!canAddMore || !canOrder || isAddingToCart"
              class="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-700 px-4 py-3 text-sm font-semibold text-white enabled:hover:bg-primary-800 disabled:bg-secondary-100 disabled:text-secondary-600"
              @click="addToCart"
            >
              <CheckIcon v-if="addedToCartRecently" class="size-5 shrink-0" aria-hidden="true" />
              <ShoppingCartIcon v-else class="size-5 shrink-0" aria-hidden="true" />
              <span v-if="isAddingToCart">{{ t('productDetail.addingToCart') }}</span>
              <span v-else-if="product.coming_soon">{{ t('productDetail.comingSoon') }}</span>
              <span v-else-if="!product.in_stock">{{ t('catalog.outOfStock') }}</span>
              <span v-else-if="!canOrder">{{
                t('productDetail.accountVerificationRequired')
              }}</span>
              <span v-else-if="!canAddMore">{{
                inCart ? t('catalog.inCart', { count: inCart }) : t('catalog.outOfStock')
              }}</span>
              <span v-else-if="addedToCartRecently">{{ t('productDetail.addedToCart') }}</span>
              <span v-else>{{ t('productDetail.addToCart') }}</span>
            </button>
            <div
              v-if="inCart"
              class="flex flex-wrap items-center justify-between gap-x-4 text-sm font-medium text-primary-700"
            >
              <button type="button" class="min-h-10 hover:underline" @click="back">
                {{ t('productDetail.continueShopping') }}
              </button>
              <RouterLink to="/checkout" class="flex min-h-10 items-center hover:underline">{{
                t('portal.checkout')
              }}</RouterLink>
            </div>
          </div>
        </div>
      </div>

      <div
        class="grid items-start gap-5 xl:gap-6"
        :class="{ 'md:grid-cols-2': product.description || product.tags?.length }"
      >
        <section
          v-if="product.description || product.tags?.length"
          class="min-w-0 rounded-xl border border-secondary-200 bg-white p-5 sm:p-6"
        >
          <h2 class="mb-3 text-lg font-semibold text-secondary-900">
            {{ t('productDetail.description') }}
          </h2>
          <ProductDescription
            v-if="product.description"
            :content="product.description"
            class="html-content overflow-x-auto text-sm leading-relaxed text-secondary-700 [overflow-wrap:anywhere]"
          />
          <div v-if="product.tags?.length" class="mt-4 flex flex-wrap gap-2">
            <span
              v-for="tag in product.tags"
              :key="tag"
              class="rounded-md bg-secondary-100 px-2 py-1 text-xs text-secondary-700 [overflow-wrap:anywhere]"
              >{{ tag }}</span
            >
          </div>
        </section>
        <ProductInfoCard :product="product" :specifications="product.specifications" />
      </div>
    </template>
  </div>
</template>
