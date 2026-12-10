<template>
  <form class="space-y-5" :aria-busy="loading" @submit.prevent="handleLogin">
    <div>
      <label for="login-email" class="mb-1.5 block text-sm font-medium text-secondary-800">
        {{ $t('auth.emailAddress') }}
      </label>
      <input
        id="login-email"
        ref="emailInput"
        v-model="email"
        type="email"
        name="email"
        autocomplete="username"
        autocapitalize="none"
        spellcheck="false"
        required
        :disabled="loading"
        :placeholder="$t('auth.emailPlaceholder')"
        class="block min-h-11 w-full rounded-lg border border-secondary-300 px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
      />
    </div>
    <div>
      <label for="login-password" class="mb-1.5 block text-sm font-medium text-secondary-800">
        {{ $t('auth.password') }}
      </label>
      <PasswordInput
        id="login-password"
        v-model="password"
        name="password"
        autocomplete="current-password"
        required
        :disabled="loading"
        :placeholder="$t('auth.passwordPlaceholder')"
      />
      <div class="mt-1.5 text-right">
        <button
          type="button"
          :disabled="loading || requestingReset"
          class="min-h-9 text-sm font-medium text-primary-700 underline-offset-4 hover:underline disabled:opacity-60"
          @click="handleForgotPassword"
        >
          {{ $t('auth.forgotPassword') }}
        </button>
      </div>
    </div>
    <p v-if="resetSent" role="status" class="rounded-lg bg-success-50 p-3 text-sm text-success-800">
      {{ $t('auth.resetEmailSentMessage', { email }) }}
    </p>
    <button
      type="submit"
      :disabled="loading"
      class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-800 disabled:opacity-60"
    >
      <ArrowPathIcon v-if="loading" aria-hidden="true" class="size-4 animate-spin" />
      {{ $t(loading ? 'auth.signingIn' : 'auth.loginButton') }}
    </button>
  </form>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { ArrowPathIcon } from '@heroicons/vue/24/outline';
import { useAuthStore } from '../../stores/auth';
import { useNotificationStore } from '../../stores/notifications';
import { useI18n } from 'vue-i18n';
import PasswordInput from './PasswordInput.vue';

const { t } = useI18n();
defineProps<{ loading: boolean }>();
const emit = defineEmits<{ login: [credentials: { email: string; password: string }] }>();
const authStore = useAuthStore();
const notificationStore = useNotificationStore();

const email = ref('');
const password = ref('');
const emailInput = ref<HTMLInputElement>();
const requestingReset = ref(false);
const resetSent = ref(false);
watch(email, () => {
  resetSent.value = false;
});

const handleLogin = () => {
  emit('login', { email: email.value, password: password.value });
};

const handleForgotPassword = async () => {
  if (!email.value.trim()) {
    emailInput.value?.focus();
    await notificationStore.warning(t('auth.emailRequired'), t('auth.emailRequiredMessage'));
    return;
  }
  if (requestingReset.value) return;
  const recipient = email.value;
  requestingReset.value = true;
  try {
    await authStore.requestPasswordReset(recipient);
    resetSent.value = recipient === email.value;
    await notificationStore.success(
      t('auth.resetEmailSent'),
      t('auth.resetEmailSentMessage', { email: recipient })
    );
  } catch {
    await notificationStore.error(t('auth.resetFailed'), t('auth.resetFailedMessage'));
  } finally {
    requestingReset.value = false;
  }
};
</script>
