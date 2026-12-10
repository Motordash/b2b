<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watchEffect } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from './stores/auth';
import Navigation from './components/Navigation.vue';
import NotificationContainer from './components/NotificationContainer.vue';
import Footer from './components/Footer.vue';

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();
const { t, locale } = useI18n();
const pageFailed = ref(false);
const hasPortal = computed(
  () => authStore.isAuthenticated && (authStore.isVerified || authStore.isAdmin)
);
const titles: Record<string, string> = {
  Home: 'navigation.home',
  Auth: 'portal.access',
  VerificationPending: 'portal.verification',
  Products: 'navigation.products',
  CategoryProducts: 'navigation.products',
  ProductDetail: 'portal.product',
  Categories: 'navigation.categories',
  Orders: 'navigation.orders',
  Checkout: 'portal.checkout',
  Profile: 'navigation.profile',
  Admin: 'navigation.admin',
  Privacy: 'privacy.title',
  Terms: 'terms.title',
  NotFound: 'notFound.title',
};

watchEffect(() => {
  document.documentElement.lang = locale.value;
  const title = titles[String(route.name)];
  document.title = title ? t(title) + ' · 4Tparts B2B' : '4Tparts B2B';
});

const removeErrorHandler = router.onError(() => {
  pageFailed.value = true;
});
const removeHook = router.afterEach((_to, _from, failure) => {
  if (!failure) pageFailed.value = false;
});
onUnmounted(() => {
  removeHook();
  removeErrorHandler();
});

function skipToContent() {
  document.getElementById('content')?.focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
}

function refresh() {
  window.location.reload();
}
onMounted(() => {
  void authStore.initAuth();
});
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-secondary-50 text-secondary-900">
    <NotificationContainer />
    <div
      v-if="authStore.initializing"
      class="grid min-h-dvh place-content-center gap-4 text-center"
      role="status"
    >
      <img src="/vite.svg" width="72" height="72" class="mx-auto" alt="4Tparts" />
      <p class="text-sm font-medium text-primary-700">{{ t('common.actions.initializing') }}</p>
    </div>

    <template v-else>
      <a href="#content" class="skip-content" @click.prevent="skipToContent">{{
        t('portal.skip')
      }}</a>
      <Navigation v-if="hasPortal" />
      <main
        id="content"
        tabindex="-1"
        class="min-w-0 flex-1 focus:outline-none"
        :class="hasPortal ? 'portal-width py-5 sm:py-7' : ''"
      >
        <div
          v-if="pageFailed"
          role="alert"
          class="mx-auto my-12 max-w-md rounded-xl border border-secondary-200 bg-white p-6"
        >
          <p class="mb-4">{{ t('portal.pageLoadError') }}</p>
          <button class="btn-primary" @click="refresh">{{ t('portal.refresh') }}</button>
        </div>
        <RouterView v-slot="{ Component, route: view }">
          <!-- One catalogue instance preserves the list while inspecting an item.
               A different item still needs its own detail view. -->
          <KeepAlive :key="authStore.user?.id ?? 'guest'" include="Products" :max="1">
            <component
              :is="Component"
              :key="
                view.name === 'CategoryProducts' || view.name === 'Products' ? 'catalog' : view.path
              "
            />
          </KeepAlive>
        </RouterView>
      </main>
      <Footer />
    </template>
  </div>
</template>
