<template>
  <div v-if="resetSuccess" role="status" class="space-y-3 text-sm text-secondary-600">
    <CheckCircleIcon aria-hidden="true" class="size-8 text-success-600" />
    <h2 class="text-lg font-semibold text-secondary-900">{{ $t('auth.passwordResetSuccess') }}</h2>
    <p>{{ $t('auth.passwordResetSuccessMessage') }}</p>
    <button
      class="min-h-11 w-full rounded-lg bg-primary-700 px-4 py-2 font-semibold text-white hover:bg-primary-800"
      @click="$emit('back-to-login')"
    >
      {{ $t('auth.backToLogin') }}
    </button>
  </div>
  <form v-else class="space-y-5 text-sm" :aria-busy="loading" @submit.prevent="handleSubmit">
    <p v-if="error" role="alert" class="rounded-lg bg-danger-50 p-3 text-danger-800">{{ error }}</p>
    <div>
      <label for="new-password" class="mb-1.5 block font-medium text-secondary-800">{{
        $t('auth.newPassword')
      }}</label>
      <PasswordInput
        id="new-password"
        v-model="newPassword"
        autocomplete="new-password"
        required
        aria-describedby="password-min"
        :disabled="loading"
        :placeholder="$t('auth.newPasswordPlaceholder')"
      />
      <p id="password-min" class="mt-1 text-xs text-secondary-600">{{ $t('auth.passwordMin') }}</p>
    </div>
    <div>
      <label for="confirm-password" class="mb-1.5 block font-medium text-secondary-800">{{
        $t('auth.confirmNewPassword')
      }}</label>
      <PasswordInput
        id="confirm-password"
        v-model="confirmPassword"
        autocomplete="new-password"
        required
        :aria-invalid="!!confirmPassword && !passwordsMatch"
        :aria-describedby="confirmPassword && !passwordsMatch ? 'mismatch' : undefined"
        :disabled="loading"
        :placeholder="$t('auth.confirmPasswordPlaceholder')"
      />
      <p
        v-if="confirmPassword && !passwordsMatch"
        id="mismatch"
        role="status"
        class="mt-1 text-xs text-danger-700"
      >
        {{ $t('auth.passwordsDoNotMatch') }}
      </p>
    </div>
    <button
      type="submit"
      :disabled="loading || !passwordsMatch || !newPassword || !confirmPassword"
      class="min-h-11 w-full rounded-lg bg-primary-700 px-4 py-2 font-semibold text-white hover:bg-primary-800 disabled:opacity-60"
    >
      {{ $t(loading ? 'auth.resettingPassword' : 'auth.resetPasswordButton') }}
    </button>
    <button
      type="button"
      :disabled="loading"
      class="min-h-10 w-full font-medium text-primary-700 hover:underline"
      @click="$emit('back-to-login')"
    >
      {{ $t('auth.backToLogin') }}
    </button>
  </form>
</template>

<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue';
import { CheckCircleIcon } from '@heroicons/vue/24/outline';
import PasswordInput from './PasswordInput.vue';
import { useAuthStore } from '../../stores/auth';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();

const props = defineProps<{
  resetToken: string;
}>();

const emit = defineEmits(['back-to-login']);

const authStore = useAuthStore();

const newPassword = ref('');
const confirmPassword = ref('');
const loading = ref(false);
const error = ref('');
const resetSuccess = ref(false);
let redirectTimer: ReturnType<typeof setTimeout> | undefined;
onUnmounted(() => clearTimeout(redirectTimer));

const passwordsMatch = computed(() => newPassword.value === confirmPassword.value);

const handleSubmit = async () => {
  if (!passwordsMatch.value) {
    error.value = t('auth.passwordsDoNotMatch');
    return;
  }

  if (newPassword.value.length < 6) {
    error.value = t('auth.passwordTooShort');
    return;
  }

  error.value = '';
  loading.value = true;

  try {
    const success = await authStore.confirmPasswordReset(props.resetToken, newPassword.value);

    if (success) {
      resetSuccess.value = true;
      // Auto-redirect to login after 3 seconds
      redirectTimer = setTimeout(() => {
        emit('back-to-login');
      }, 3000);
    } else {
      error.value = authStore.error || t('auth.resetFailed');
    }
  } catch (err: any) {
    console.error('Password reset error:', err);
    error.value = err.message || t('auth.resetFailed');
  } finally {
    loading.value = false;
  }
};
</script>
