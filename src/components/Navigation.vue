<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { onClickOutside, onKeyStroke, useMediaQuery, useEventBus } from '@vueuse/core';
import {
  ArrowRightStartOnRectangleIcon,
  Bars3Icon,
  ChevronDownIcon,
  ShoppingCartIcon,
  UserIcon,
} from '@heroicons/vue/24/outline';
import { useAuthStore } from '@/stores/auth';
import { useCartStore } from '@/stores/cart';
import CartDrawer from './cart/CartDrawer.vue';
import LanguageSwitcher from './LanguageSwitcher.vue';
import MobileNavigation from './MobileNavigation.vue';
import BrandMark from './BrandMark.vue';
import GlobalSearch from './GlobalSearch.vue';
import { usePortalLinks } from './portalLinks';

const auth = useAuthStore();
const cart = useCartStore();
const links = usePortalLinks();
const route = useRoute();
const { t } = useI18n();
const account = ref<HTMLElement>();
const accountButton = ref<HTMLButtonElement>();
const cartButton = ref<HTMLButtonElement>();
const pane = ref<'account' | 'cart' | 'menu' | null>(null);
useEventBus('4tparts:open-cart').on(() => {
  pane.value = 'cart';
});
const initials = computed(() =>
  [auth.user?.first_name, auth.user?.last_name]
    .map((value) => value?.trim().charAt(0))
    .join('')
    .toUpperCase()
);
const desktop = useMediaQuery('(min-width: 768px)');
watch(desktop, () => {
  if (pane.value !== 'cart') pane.value = null;
});
watch(
  () => route.fullPath,
  () => {
    pane.value = null;
  }
);
onClickOutside(account, () => {
  if (pane.value === 'account') pane.value = null;
});
onKeyStroke('Escape', () => {
  if (pane.value !== 'account') return;
  pane.value = null;
  accountButton.value?.focus();
});
function leaveAccount(event: FocusEvent) {
  if (
    pane.value === 'account' &&
    event.relatedTarget &&
    !account.value?.contains(event.relatedTarget as Node)
  )
    pane.value = null;
}
function closeCart() {
  if (pane.value !== 'cart') return;
  pane.value = null;
  void nextTick(() => cartButton.value?.focus({ preventScroll: true }));
}
async function logout() {
  pane.value = null;
  await auth.logout();
}
</script>

<template>
  <header class="sticky top-0 z-40 border-b border-primary-200 bg-white">
    <div
      class="portal-width flex flex-wrap items-center gap-x-1 min-[380px]:gap-x-3 gap-y-1 pb-2.5 md:min-h-[72px] md:flex-nowrap md:gap-x-6 md:py-2 lg:gap-x-10"
    >
      <div class="flex h-14 shrink-0 items-center gap-2">
        <button
          type="button"
          :aria-label="t('navigation.menu')"
          aria-controls="mobile-menu"
          :aria-expanded="pane === 'menu'"
          class="-ml-2 grid size-10 place-items-center rounded-lg text-primary-800 hover:bg-primary-50 md:hidden"
          @click="pane = 'menu'"
        >
          <Bars3Icon class="size-6" aria-hidden="true" />
        </button>
        <RouterLink
          to="/"
          class="flex items-center gap-2 rounded-md"
          :aria-label="'4Tparts B2B · ' + t('navigation.home')"
        >
          <BrandMark />
        </RouterLink>
      </div>
      <GlobalSearch
        class="order-last w-full min-w-0 md:order-none md:flex-1"
        :disabled="pane === 'menu' || pane === 'cart'"
      />
      <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-3 lg:gap-5">
        <div class="hidden md:block">
          <LanguageSwitcher compact />
        </div>
        <button
          ref="cartButton"
          type="button"
          class="relative inline-flex min-h-11 min-w-10 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium text-primary-800 hover:bg-primary-50"
          :aria-label="t('navigation.cart') + ' (' + cart.item_count + ')'"
          :aria-expanded="pane === 'cart'"
          aria-haspopup="dialog"
          @click="pane = 'cart'"
        >
          <ShoppingCartIcon class="size-[23px]" aria-hidden="true" />
          <span class="hidden lg:inline">{{ t('navigation.cart') }}</span>
          <span
            v-if="cart.item_count"
            class="absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary-700 px-1 text-[11px] font-semibold tabular-nums text-white lg:static"
          >
            {{ cart.item_count > 99 ? '99+' : cart.item_count }}
          </span>
        </button>
        <div ref="account" class="relative" @focusout="leaveAccount">
          <button
            ref="accountButton"
            type="button"
            class="flex min-h-11 min-w-10 items-center justify-center gap-1 rounded-lg hover:bg-primary-50"
            :aria-label="t('navigation.account')"
            aria-controls="account-links"
            :aria-expanded="pane === 'account'"
            @click="pane = pane === 'account' ? null : 'account'"
          >
            <span
              class="grid size-[34px] place-items-center rounded-full bg-primary-100 text-xs font-semibold text-primary-800"
            >
              <template v-if="initials">{{ initials }}</template>
              <UserIcon v-else class="size-5" aria-hidden="true" />
            </span>
            <ChevronDownIcon class="hidden size-4 text-secondary-500 sm:block" aria-hidden="true" />
          </button>
          <div
            v-if="pane === 'account'"
            id="account-links"
            class="portal-popup right-0 w-72 max-w-[calc(100vw-2rem)]"
          >
            <div class="border-b border-secondary-200 px-4 py-3 text-sm">
              <p class="truncate font-semibold text-secondary-900">
                {{ auth.user?.company_name || t('navigation.account') }}
              </p>
              <p class="truncate text-xs text-secondary-600">{{ auth.user?.email }}</p>
            </div>
            <div class="p-1.5">
              <RouterLink
                v-for="link in links.filter((item) =>
                  ['profile', 'orders', 'admin'].includes(item.key)
                )"
                :key="link.key"
                :to="link.to"
                class="portal-option"
                @click="pane = null"
              >
                <component :is="link.icon" class="size-5" aria-hidden="true" />
                {{ link.title }}
              </RouterLink>
              <button type="button" class="portal-option" @click="logout">
                <ArrowRightStartOnRectangleIcon class="size-5" aria-hidden="true" />{{
                  t('navigation.signOut')
                }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <nav
      class="hidden bg-primary-800 text-sm text-white md:block"
      :aria-label="t('navigation.menu')"
    >
      <div class="portal-width flex items-center gap-5 lg:gap-8">
        <RouterLink
          v-for="link in links.filter((item) => item.key !== 'profile')"
          :key="link.key"
          :to="link.to"
          :class="[
            link.active
              ? 'border-white text-white'
              : 'border-transparent text-primary-100 hover:border-primary-300 hover:text-white',
            { 'ml-auto': link.key === 'admin' },
          ]"
          :aria-current="link.active ? 'page' : undefined"
          class="flex min-h-11 items-center gap-2 border-b-[3px] pt-[3px] font-medium transition-colors focus-visible:outline-white focus-visible:-outline-offset-4"
        >
          <component :is="link.icon" class="size-[18px]" aria-hidden="true" />
          {{ link.title }}
        </RouterLink>
      </div>
    </nav>
  </header>
  <MobileNavigation :is-open="pane === 'menu'" @close="pane = null" @logout="logout" />
  <CartDrawer :is-open="pane === 'cart'" @close="closeCart" />
</template>
