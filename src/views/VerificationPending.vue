<template>
  <AccountLayout>
    <ClockIcon aria-hidden="true" class="mb-4 size-9 text-primary-600" />
    <h1 class="text-2xl font-semibold tracking-tight text-secondary-900">
      {{ $t('accountUi.pending') }}
    </h1>
    <p class="mt-3 text-sm leading-6 text-secondary-600">
      {{ $t('accountUi.pendingMessage') }}
    </p>
    <dl class="mt-6 space-y-3 rounded-lg bg-secondary-50 p-4 text-sm [overflow-wrap:anywhere]">
      <div v-for="field in fields" :key="field.key">
        <dt class="text-secondary-500">{{ $t(field.label) }}</dt>
        <dd class="mt-0.5 font-medium text-secondary-900">
          {{ authStore.userProfile?.[field.key] || '—' }}
        </dd>
      </div>
    </dl>
    <template #actions>
      <button
        class="inline-flex min-h-10 items-center gap-2 font-semibold text-primary-700 hover:underline"
        @click="logout"
      >
        <ArrowRightStartOnRectangleIcon aria-hidden="true" class="size-4" />
        {{ $t('verificationPending.signOut') }}
      </button>
    </template>
  </AccountLayout>
</template>

<script setup lang="ts">
import { ClockIcon, ArrowRightStartOnRectangleIcon } from '@heroicons/vue/24/outline';
import { useRouter } from 'vue-router';
import AccountLayout from '../components/auth/AccountLayout.vue';
import { useAuthStore } from '../stores/auth';

const authStore = useAuthStore();
const router = useRouter();
const fields = [
  { key: 'company_name', label: 'profile.fields.companyName' },
  { key: 'email', label: 'profile.fields.email' },
  { key: 'btw_number', label: 'profile.fields.btwNumber' },
] as const;

const logout = async () => {
  try {
    await authStore.logout();
    router.push('/auth');
  } catch (error) {
    console.error('Logout error:', error);
  }
};
</script>
