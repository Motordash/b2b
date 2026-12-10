<script setup lang="ts">
import { useRouter } from 'vue-router';
import { ArrowLeftIcon } from '@heroicons/vue/24/outline';
import { useAuthStore } from '@/stores/auth';

const router = useRouter();
const auth = useAuthStore();

function back() {
  if (window.history.state?.back) router.back();
  else void router.push(auth.isAuthenticated ? '/' : '/auth');
}
</script>

<template>
  <div class="mx-auto grid min-h-[60dvh] max-w-xl content-center px-4 py-12 text-center">
    <p class="mb-3 text-sm font-semibold text-primary-600">404 · 4Tparts B2B</p>
    <h1 class="mb-3 text-2xl font-semibold tracking-tight">{{ $t('notFound.title') }}</h1>
    <p class="text-secondary-600">{{ $t('notFound.description') }}</p>
    <div class="mt-6 flex flex-wrap justify-center gap-3">
      <button
        type="button"
        class="inline-flex min-h-11 items-center gap-2 rounded-lg border border-secondary-300 bg-white px-4 text-sm font-medium hover:bg-secondary-100"
        @click="back"
      >
        <ArrowLeftIcon class="size-4" aria-hidden="true" />{{ $t('notFound.goBack') }}
      </button>
      <RouterLink :to="auth.isAuthenticated ? '/' : '/auth'" class="btn-primary">
        {{ auth.isAuthenticated ? $t('notFound.backHome') : $t('auth.login') }}
      </RouterLink>
    </div>
    <div v-if="auth.isAuthenticated" class="mt-7 flex flex-wrap justify-center gap-5">
      <RouterLink
        v-for="key in ['products', 'categories', 'orders', 'profile']"
        :key="key"
        :to="'/' + key"
        class="portal-link"
      >
        {{ $t('navigation.' + key) }}
      </RouterLink>
    </div>
    <p class="mt-7 text-sm text-secondary-600">
      {{ $t('notFound.needHelp') }}
      <a href="mailto:support@4Tparts.com" class="font-medium text-primary-700 underline"
        >support@4Tparts.com</a
      >
    </p>
  </div>
</template>
