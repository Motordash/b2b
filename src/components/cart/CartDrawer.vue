<template>
  <Teleport to="body">
    <dialog
      ref="drawer"
      aria-labelledby="cart-title"
      aria-modal="true"
      class="cart-drawer fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-[30rem] overflow-hidden bg-white p-0 text-secondary-900 shadow-xl backdrop:bg-primary-900/45"
      @cancel.prevent="closeDrawer"
      @click.self="closeDrawer"
    >
      <div v-if="isOpen" class="flex h-full min-h-0 flex-col">
        <header
          class="flex shrink-0 items-center justify-between gap-2 border-b border-secondary-200 px-4 py-3 sm:px-6"
        >
          <h2 id="cart-title" class="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <ShoppingCartIcon aria-hidden="true" class="size-5 text-primary-600" />
            {{ $t('cart.shoppingCart') }}
            <span
              v-if="cartStore.item_count > 0"
              class="rounded-full bg-primary-50 px-2 py-0.5 text-sm font-medium tabular-nums text-primary-700"
              aria-live="polite"
            >
              {{ cartStore.item_count }}
            </span>
          </h2>
          <button
            type="button"
            autofocus
            :aria-label="$t('common.actions.close')"
            class="-mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-secondary-600 hover:bg-secondary-100"
            @click="closeDrawer"
          >
            <XMarkIcon class="size-5" aria-hidden="true" />
          </button>
        </header>
        <div
          v-if="cartStore.item_count === 0"
          class="flex min-h-0 flex-1 flex-col items-center overflow-auto px-6 py-8 text-center"
        >
          <ShoppingCartIcon
            aria-hidden="true"
            class="mt-auto mb-4 size-10 shrink-0 text-primary-400"
          />
          <h3 class="text-lg font-semibold">{{ $t('cart.emptyTitle') }}</h3>
          <p class="mt-2 max-w-xs text-sm leading-6 text-secondary-600">
            {{ $t('cart.emptyMessage') }}
          </p>
          <button
            class="mt-5 mb-auto min-h-11 rounded-lg bg-primary-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-800"
            @click="goToProducts"
          >
            {{ $t('cart.browseProducts') }}
          </button>
        </div>
        <div v-else class="cart-body flex min-h-0 flex-1 flex-col overflow-auto overscroll-contain">
          <div
            class="cart-lines min-h-36 flex-1 divide-y divide-secondary-200 overflow-y-auto px-4 sm:px-6"
          >
            <CartItem
              v-for="item in cartStore.items"
              :key="item.product_id"
              :item="item"
              @update-quantity="cartStore.updateQuantity"
              @remove-item="cartStore.removeItem"
            />
          </div>
          <div
            class="cart-bottom shrink-0 border-t border-secondary-200 bg-secondary-50 px-4 pt-4 sm:px-6"
          >
            <CartSummary @close="closeDrawer" />
          </div>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watchPostEffect } from 'vue';
import { useRouter } from 'vue-router';
import { ShoppingCartIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { useCartStore } from '../../stores/cart';
import CartItem from './CartItem.vue';
import CartSummary from './CartSummary.vue';

const props = defineProps<{ isOpen: boolean }>();
const emit = defineEmits<{ close: [] }>();
const cartStore = useCartStore();
const router = useRouter();
const drawer = ref<HTMLDialogElement>();

watchPostEffect((onCleanup) => {
  const panel = drawer.value;
  if (!props.isOpen || !panel) return;
  const overflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  panel.showModal();
  onCleanup(() => {
    panel.close();
    document.body.style.overflow = overflow;
  });
});

function closeDrawer() {
  emit('close');
}

function goToProducts() {
  closeDrawer();
  router.push('/products');
}
</script>

<style scoped>
.cart-bottom {
  padding-bottom: max(0.75rem, env(safe-area-inset-bottom));
}
@media (max-height: 580px) {
  .cart-lines {
    overflow-y: visible;
    flex: none;
    min-height: auto;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .cart-drawer[open] {
    animation: open-cart 160ms ease-out;
  }
  @keyframes open-cart {
    from {
      transform: translateX(100%);
    }
  }
}
</style>
