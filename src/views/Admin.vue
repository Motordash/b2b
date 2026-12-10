<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ClipboardDocumentListIcon,
  CubeIcon,
  Squares2X2Icon,
  BuildingStorefrontIcon,
  UsersIcon,
} from '@heroicons/vue/24/outline';
import { useAuthStore } from '../stores/auth';
import ErpCatalogManagement from '../components/admin/management/ErpCatalogManagement.vue';
import ProductsManagement from '../components/admin/management/ProductsManagement.vue';
import CategoriesManagement from '../components/admin/management/CategoriesManagement.vue';
import UsersManagement from '../components/admin/management/UsersManagement.vue';
import OrdersManagement from '../components/admin/management/OrdersManagement.vue';
import StockManagement from '../components/admin/management/StockManagement.vue';
import '../components/admin/admin.css';

const authStore = useAuthStore();
const route = useRoute();
const router = useRouter();
const tabs = [
  { key: 'orders', icon: ClipboardDocumentListIcon, component: OrdersManagement },
  {
    key: 'products',
    icon: CubeIcon,
    component:
      import.meta.env.VITE_ERP_CATALOG_ENABLED === 'true'
        ? ErpCatalogManagement
        : ProductsManagement,
  },
  { key: 'categories', icon: Squares2X2Icon, component: CategoriesManagement },
  { key: 'stock', icon: BuildingStorefrontIcon, component: StockManagement },
  { key: 'users', icon: UsersIcon, component: UsersManagement },
] as const;

const active = computed(() => tabs.find((tab) => tab.key === route.query.tab) ?? tabs[0]);
const section = computed({
  get: () => active.value.key,
  set: (tab) => {
    void router.push({ name: 'Admin', query: { tab } });
  },
});

onMounted(() => {
  if (!authStore.isAdmin) window.location.href = '/';
});
</script>

<template>
  <div v-if="authStore.isAdmin" class="management min-w-0">
    <header
      class="mb-4 flex items-center justify-between gap-3 border-b border-secondary-200 pb-4 md:flex-col md:items-start lg:flex-row lg:items-center"
    >
      <h1 class="text-2xl font-semibold tracking-tight text-secondary-900">
        {{ $t('navigation.admin') }}
      </h1>
      <nav class="hidden flex-wrap gap-1 md:flex" :aria-label="$t('navigation.admin')">
        <RouterLink
          v-for="tab in tabs"
          :key="tab.key"
          :to="{ name: 'Admin', query: { tab: tab.key } }"
          :aria-current-value="tab.key === active.key ? 'page' : 'false'"
          class="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors"
          :class="
            active.key === tab.key
              ? 'bg-primary-700 text-white'
              : 'text-secondary-600 hover:bg-primary-100 hover:text-primary-800'
          "
        >
          <component :is="tab.icon" class="size-[18px]" aria-hidden="true" />
          {{ $t('management.' + tab.key) }}
        </RouterLink>
      </nav>
      <label class="min-w-0 flex-1 md:hidden">
        <span class="sr-only">{{ $t('navigation.admin') }}</span>
        <select v-model="section" class="admin-input w-full">
          <option v-for="tab in tabs" :key="tab.key" :value="tab.key">
            {{ $t('management.' + tab.key) }}
          </option>
        </select>
      </label>
    </header>
    <KeepAlive>
      <component :is="active.component" />
    </KeepAlive>
  </div>
</template>
