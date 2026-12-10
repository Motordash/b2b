<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowRightIcon,
  CheckBadgeIcon,
  ChevronRightIcon,
  ClipboardDocumentListIcon,
  CubeIcon,
  UserCircleIcon,
} from '@heroicons/vue/24/outline';
import { useAuthStore } from '@/stores/auth';
import { useCategoryStore } from '@/stores/categories';
import HomeHistory from '@/components/product/HomeHistory.vue';
import ProductCarousel from '@/components/product/ProductCarousel.vue';

const auth = useAuthStore();
const categories = useCategoryStore();
const { t, locale } = useI18n();
const actions = [
  { to: '/products', label: 'portal.catalog', description: 'portal.browse', icon: CubeIcon },
  {
    to: '/orders',
    label: 'navigation.orders',
    description: 'portal.invoices',
    icon: ClipboardDocumentListIcon,
  },
  {
    to: '/profile',
    label: 'navigation.profile',
    description: 'portal.details',
    icon: UserCircleIcon,
  },
];
const roots = computed(() =>
  [...categories.rootCategories]
    .sort(
      (a, b) =>
        (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name, locale.value)
    )
    .slice(0, 8)
);

onMounted(() => {
  if (!categories.isLoading) void categories.fetchCategories();
});
</script>

<template>
  <div class="space-y-7 sm:space-y-8">
    <section>
      <div class="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h1
          class="min-w-0 text-2xl font-semibold tracking-tight text-secondary-900 [overflow-wrap:anywhere]"
        >
          {{
            auth.user?.first_name
              ? t('portal.welcome', { name: auth.user.first_name })
              : t('portal.overview')
          }}
        </h1>
        <RouterLink
          to="/profile"
          class="flex min-w-0 max-w-full items-center gap-2 text-sm text-secondary-600 hover:text-primary-700"
        >
          <CheckBadgeIcon class="size-5 shrink-0 text-success-600" aria-hidden="true" />
          <span class="truncate">{{ auth.user?.company_name || t('portal.customer') }}</span>
          <span class="shrink-0 text-xs text-secondary-500"
            >·
            {{
              auth.isAdmin
                ? t('home.accountStatus.administrator')
                : t('home.accountStatus.verified')
            }}</span
          >
        </RouterLink>
      </div>
      <div class="grid gap-3 md:grid-cols-3 md:gap-4">
        <RouterLink
          v-for="(action, index) in actions"
          :key="action.to"
          :to="action.to"
          class="group flex min-w-0 items-center gap-3 rounded-xl border p-4 transition-colors lg:gap-4 lg:p-5"
          :class="
            index === 0
              ? 'border-primary-700 bg-primary-700 text-white hover:bg-primary-800'
              : 'border-secondary-200 bg-white hover:border-primary-300'
          "
        >
          <div
            class="grid size-10 shrink-0 place-items-center rounded-lg lg:size-11"
            :class="index === 0 ? 'bg-white/10 text-white' : 'bg-primary-50 text-primary-600'"
          >
            <component :is="action.icon" class="size-6" aria-hidden="true" />
          </div>
          <div class="min-w-0 flex-1">
            <span class="block font-semibold tracking-tight [overflow-wrap:anywhere]">{{
              t(action.label)
            }}</span>
            <span
              class="mt-0.5 block text-sm leading-5"
              :class="index === 0 ? 'text-primary-100' : 'text-secondary-600'"
              >{{ t(action.description) }}</span
            >
          </div>
          <ArrowRightIcon
            class="size-[18px] shrink-0 transition-transform group-hover:translate-x-0.5 md:hidden lg:block"
            :class="index === 0 ? 'text-white' : 'text-primary-500'"
            aria-hidden="true"
          />
        </RouterLink>
      </div>
    </section>

    <HomeHistory
      v-if="auth.isCustomer && auth.user?.id"
      :key="auth.user.id"
      :account="auth.user.id"
    />
    <ProductCarousel />

    <section
      v-if="roots.length || categories.error || categories.isLoading"
      aria-labelledby="home-categories"
    >
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="home-categories" class="text-lg font-semibold tracking-tight">
          {{ t('navigation.categories') }}
        </h2>
        <RouterLink to="/categories" class="portal-link">
          {{ t('portal.allCategories') }} <ArrowRightIcon class="size-4" aria-hidden="true" />
        </RouterLink>
      </div>
      <div
        v-if="categories.error"
        class="rounded-xl border border-secondary-200 bg-white p-5 text-sm"
        role="alert"
      >
        {{ t('categories.error') }}
        <button
          type="button"
          class="ml-2 font-semibold underline"
          @click="categories.fetchCategories()"
        >
          {{ t('portal.retry') }}
        </button>
      </div>
      <div
        v-else-if="roots.length"
        class="grid gap-px overflow-hidden rounded-xl border border-secondary-200 bg-secondary-200 sm:grid-cols-2 lg:grid-cols-4"
      >
        <RouterLink
          v-for="category in roots"
          :key="category.id"
          :to="{ name: 'CategoryProducts', params: { categoryId: category.id } }"
          class="flex min-h-14 items-center justify-between gap-3 bg-white px-4 py-3 text-sm font-medium text-secondary-800 hover:bg-primary-50 focus-visible:-outline-offset-2"
        >
          <span class="min-w-0 [overflow-wrap:anywhere]">{{ category.name }}</span>
          <ChevronRightIcon class="size-4 shrink-0 text-primary-400" aria-hidden="true" />
        </RouterLink>
      </div>
      <p v-else role="status" class="text-sm text-secondary-500">{{ t('categories.loading') }}</p>
    </section>
  </div>
</template>
