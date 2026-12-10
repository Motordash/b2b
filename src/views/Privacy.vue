<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '@/stores/auth';
import { ArrowLeftIcon } from '@heroicons/vue/24/outline';
import BrandMark from '@/components/BrandMark.vue';
import LanguageSwitcher from '@/components/LanguageSwitcher.vue';

const auth = useAuthStore();
function backToTop() {
  document.getElementById('content')?.focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
}
const { locale } = useI18n();
const date = computed(() =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'long' }).format(new Date(2025, 9, 29))
);
</script>

<template>
  <div class="legal-page mx-auto max-w-4xl" :class="!auth.isAuthenticated && 'px-4 py-5 sm:px-6'">
    <header
      v-if="!auth.isAuthenticated"
      class="mb-8 flex flex-wrap items-center justify-between gap-2"
    >
      <RouterLink to="/auth"><BrandMark /></RouterLink>
      <LanguageSwitcher compact />
    </header>
    <RouterLink :to="auth.isAuthenticated ? '/' : '/auth'" class="portal-link mb-4">
      <ArrowLeftIcon class="size-4" aria-hidden="true" />
      {{ auth.isAuthenticated ? $t('navigation.home') : $t('auth.login') }}
    </RouterLink>
    <h1 class="text-2xl font-semibold tracking-tight">{{ $t('privacy.title') }}</h1>
    <p class="mt-1 mb-6 text-sm text-secondary-600">{{ $t('privacy.lastUpdated', { date }) }}</p>
    <article class="rounded-xl border border-secondary-200 bg-white px-5 sm:px-8">
      <!-- Introduction -->
      <section>
        <h2 class="text-lg font-semibold text-secondary-900 mb-3">
          {{ $t('privacy.introduction.title') }}
        </h2>
        <p class="text-gray-700 leading-relaxed">{{ $t('privacy.introduction.content') }}</p>
      </section>

      <!-- Data Collection -->
      <section>
        <h2 class="text-lg font-semibold text-secondary-900 mb-3">
          {{ $t('privacy.dataCollection.title') }}
        </h2>

        <div class="space-y-4">
          <div>
            <h3 class="text-base font-semibold text-secondary-900 mb-1">
              {{ $t('privacy.dataCollection.personal.title') }}
            </h3>
            <p class="text-gray-700 leading-relaxed">
              {{ $t('privacy.dataCollection.personal.content') }}
            </p>
          </div>

          <div>
            <h3 class="text-base font-semibold text-secondary-900 mb-1">
              {{ $t('privacy.dataCollection.automatic.title') }}
            </h3>
            <p class="text-gray-700 leading-relaxed">
              {{ $t('privacy.dataCollection.automatic.content') }}
            </p>
          </div>

          <div>
            <h3 class="text-base font-semibold text-secondary-900 mb-1">
              {{ $t('privacy.dataCollection.business.title') }}
            </h3>
            <p class="text-gray-700 leading-relaxed">
              {{ $t('privacy.dataCollection.business.content') }}
            </p>
          </div>
        </div>
      </section>

      <!-- How We Use Your Information -->
      <section>
        <h2 class="text-lg font-semibold text-secondary-900 mb-3">
          {{ $t('privacy.dataUse.title') }}
        </h2>
        <p class="text-gray-700 font-medium mb-3">{{ $t('privacy.dataUse.purposes.title') }}</p>
        <ul class="list-disc list-inside space-y-2 text-gray-700 ml-4">
          <li>{{ $t('privacy.dataUse.purposes.item1') }}</li>
          <li>{{ $t('privacy.dataUse.purposes.item2') }}</li>
          <li>{{ $t('privacy.dataUse.purposes.item3') }}</li>
          <li>{{ $t('privacy.dataUse.purposes.item4') }}</li>
          <li>{{ $t('privacy.dataUse.purposes.item5') }}</li>
          <li>{{ $t('privacy.dataUse.purposes.item6') }}</li>
        </ul>
      </section>

      <!-- Information Sharing -->
      <section>
        <h2 class="text-lg font-semibold text-secondary-900 mb-3">
          {{ $t('privacy.dataSharing.title') }}
        </h2>
        <p class="text-gray-700 leading-relaxed mb-3">{{ $t('privacy.dataSharing.intro') }}</p>
        <ul class="list-disc list-inside space-y-2 text-gray-700 ml-4">
          <li>{{ $t('privacy.dataSharing.service') }}</li>
          <li>{{ $t('privacy.dataSharing.legal') }}</li>
          <li>{{ $t('privacy.dataSharing.business') }}</li>
          <li>{{ $t('privacy.dataSharing.consent') }}</li>
        </ul>
      </section>

      <!-- GDPR Compliance -->
      <section>
        <h2 class="text-xl sm:text-2xl font-bold text-primary-900 mb-3 sm:mb-4 flex items-center">
          <svg
            class="w-5 h-5 sm:w-6 sm:h-6 mr-2 text-primary-600 flex-shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
            />
          </svg>
          {{ $t('privacy.gdpr.title') }}
        </h2>
        <p class="text-gray-700 leading-relaxed mb-3 font-medium">{{ $t('privacy.gdpr.intro') }}</p>
        <ul class="list-disc list-inside space-y-2 text-gray-700 ml-4 mb-4">
          <li>{{ $t('privacy.gdpr.access') }}</li>
          <li>{{ $t('privacy.gdpr.rectify') }}</li>
          <li>{{ $t('privacy.gdpr.erase') }}</li>
          <li>{{ $t('privacy.gdpr.restrict') }}</li>
          <li>{{ $t('privacy.gdpr.portability') }}</li>
          <li>{{ $t('privacy.gdpr.object') }}</li>
        </ul>
        <p class="text-gray-700 leading-relaxed font-medium">{{ $t('privacy.gdpr.contact') }}</p>
      </section>

      <!-- Cookies -->
      <section>
        <h2 class="text-lg font-semibold text-secondary-900 mb-3">
          {{ $t('privacy.cookies.title') }}
        </h2>
        <p class="text-gray-700 leading-relaxed">{{ $t('privacy.cookies.content') }}</p>
      </section>

      <!-- Security -->
      <section>
        <h2 class="text-lg font-semibold text-secondary-900 mb-3">
          {{ $t('privacy.security.title') }}
        </h2>
        <p class="text-gray-700 leading-relaxed">{{ $t('privacy.security.content') }}</p>
      </section>

      <!-- Data Retention -->
      <section>
        <h2 class="text-lg font-semibold text-secondary-900 mb-3">
          {{ $t('privacy.retention.title') }}
        </h2>
        <p class="text-gray-700 leading-relaxed">{{ $t('privacy.retention.content') }}</p>
      </section>

      <!-- Contact -->
      <section>
        <h2 class="text-xl sm:text-2xl font-bold text-gray-900 mb-3 sm:mb-4 flex items-center">
          <svg
            class="w-5 h-5 sm:w-6 sm:h-6 mr-2 text-secondary-600 flex-shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
            />
          </svg>
          {{ $t('privacy.contact.title') }}
        </h2>
        <p class="text-gray-700 leading-relaxed mb-4">{{ $t('privacy.contact.content') }}</p>
        <div class="space-y-2 text-gray-700">
          <p class="font-bold">{{ $t('privacy.contact.email') }}</p>
          <p class="font-bold">{{ $t('privacy.contact.phone') }}</p>
        </div>
      </section>
    </article>
    <div class="mt-5 flex flex-wrap items-center justify-between gap-4">
      <RouterLink :to="auth.isAuthenticated ? '/' : '/auth'" class="portal-link">
        <ArrowLeftIcon class="size-4" aria-hidden="true" />{{
          auth.isAuthenticated ? $t('navigation.home') : $t('auth.login')
        }}
      </RouterLink>
      <a class="portal-link" href="#content" @click.prevent="backToTop">{{
        $t('portal.backTop')
      }}</a>
    </div>
  </div>
</template>
