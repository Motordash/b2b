<template>
  <AccountLayout :wide="!isLoginMode && !isPasswordResetMode">
    <h1
      ref="title"
      tabindex="-1"
      class="text-2xl font-semibold tracking-tight text-secondary-900 focus:outline-none"
    >
      {{
        $t(
          isPasswordResetMode
            ? 'auth.resetYourPassword'
            : isLoginMode
              ? 'accountUi.loginTitle'
              : 'accountUi.registerTitle'
        )
      }}
    </h1>
    <p v-if="isLoginMode || isPasswordResetMode" class="mt-2 text-sm leading-6 text-secondary-600">
      {{ $t(isPasswordResetMode ? 'auth.resetPasswordInstruction' : 'accountUi.loginIntro') }}
    </p>
    <p v-else class="mt-2 text-sm leading-6 text-secondary-600">{{ $t('accountUi.required') }}</p>
    <div class="mt-6">
      <PasswordResetForm
        v-if="isPasswordResetMode"
        :reset-token="resetToken"
        @back-to-login="handleBackToLogin"
      />
      <LoginForm v-else-if="isLoginMode" :loading="authStore.loading" @login="handleLogin" />
      <RegisterForm
        v-else
        :loading="authStore.loading"
        :vat-validation="vatValidation"
        :can-submit="canSubmitRegister"
        :passwords-match="passwordsMatch"
        :form="registerForm"
        @vat-input="validateBTW"
        @submit="handleRegister"
      />
    </div>

    <template v-if="!isPasswordResetMode" #actions>
      {{ isLoginMode ? $t('auth.dontHaveAccount') : $t('auth.alreadyHaveAccount') }}
      <button
        class="ml-1 min-h-9 font-semibold text-primary-700 underline-offset-4 hover:underline disabled:opacity-60"
        :disabled="authStore.loading"
        @click="toggleMode"
      >
        {{ isLoginMode ? $t('auth.signUpHere') : $t('auth.signInHere') }}
      </button>
    </template>
    <template v-if="!isLoginMode && !isPasswordResetMode" #footnote>
      <p class="mx-auto mt-5 max-w-md text-center text-sm leading-6 text-secondary-600">
        {{ $t('auth.agreeToTerms') }}
        <RouterLink
          to="/terms"
          target="_blank"
          rel="noopener noreferrer"
          class="font-medium text-primary-700 underline underline-offset-2"
        >
          {{ $t('auth.termsOfService') }}
        </RouterLink>
        &amp;
        <RouterLink
          to="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          class="font-medium text-primary-700 underline underline-offset-2"
        >
          {{ $t('auth.privacyPolicy') }}
        </RouterLink>
      </p>
    </template>
  </AccountLayout>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ref, computed, watch, onUnmounted, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import AccountLayout from '../components/auth/AccountLayout.vue';
import LoginForm from '../components/auth/LoginForm.vue';
import RegisterForm from '../components/auth/RegisterForm.vue';
import PasswordResetForm from '../components/auth/PasswordResetForm.vue';
import { useAuthStore } from '../stores/auth';
import { useNotificationStore } from '../stores/notifications';
import { validateVATNumber, type VATValidationResult } from '../utils/vatValidation';

const { t } = useI18n();
const title = ref<HTMLHeadingElement>();
const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();
const notificationStore = useNotificationStore();
const isLoginMode = ref(true);

// Password reset mode detection
const isPasswordResetMode = ref(false);
const resetToken = ref('');

// Function to check and set password reset mode
const checkPasswordResetMode = () => {
  if (route.query.mode === 'resetPassword' && route.query.token) {
    isPasswordResetMode.value = true;
    resetToken.value = route.query.token as string;
    isLoginMode.value = false;
  } else {
    // Reset if no query params
    if (isPasswordResetMode.value) {
      isPasswordResetMode.value = false;
      resetToken.value = '';
      isLoginMode.value = true;
    }
  }
};

watch(() => route.query, checkPasswordResetMode, { immediate: true });

const focusTitle = () =>
  nextTick(() => {
    title.value?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  });

// Handle back to login from password reset
const handleBackToLogin = () => {
  isPasswordResetMode.value = false;
  resetToken.value = '';
  isLoginMode.value = true;
  // Clear query params
  router.replace('/auth');
  void focusTitle();
};

// Form data
const registerForm = ref({
  first_name: '',
  last_name: '',
  company_name: '',
  email: '',
  password: '',
  confirmPassword: '',
  phone: '',
  btw_number: '',
  address: {
    street: '',
    house_number: '',
    postal_code: '',
    city: '',
    country: 'Belgium',
  },
});

const passwordsMatch = computed(
  () => registerForm.value.password === registerForm.value.confirmPassword
);

// BTW validation
const vatValidation = ref<VATValidationResult>({ isValid: true });

const validateBTW = () => {
  if (!registerForm.value.btw_number.trim()) {
    vatValidation.value = { isValid: false, error: t('auth.vatRequired') };
    return;
  }
  vatValidation.value = validateVATNumber(registerForm.value.btw_number);
};

// Watch BTW input for real-time validation
let btwTimeout: ReturnType<typeof setTimeout> | undefined;
onUnmounted(() => clearTimeout(btwTimeout));
watch(
  () => registerForm.value.btw_number,
  () => {
    if (btwTimeout) clearTimeout(btwTimeout);
    btwTimeout = setTimeout(() => {
      if (registerForm.value.btw_number.trim()) {
        validateBTW();
      } else {
        vatValidation.value = { isValid: true };
      }
    }, 500);
  }
);

const canSubmitRegister = computed(
  () =>
    passwordsMatch.value &&
    vatValidation.value.isValid &&
    registerForm.value.btw_number.trim() !== ''
);

// Clear error when switching modes
watch(isLoginMode, () => {
  authStore.clearError();
});

const toggleMode = () => {
  isLoginMode.value = !isLoginMode.value;
  void focusTitle();
  authStore.clearError();
};

const handleLogin = async (loginData: { email: string; password: string }) => {
  try {
    await authStore.login(loginData);
    router.push('/');
  } catch (error) {
    // Error notifications are now handled by the auth store
    console.error('Login error:', error);
  }
};

const handleRegister = async () => {
  if (!passwordsMatch.value) {
    await notificationStore.warning(t('auth.passwordMismatch'), t('auth.passwordMismatchMessage'));
    return;
  }

  // Extra BTW validatie voor submit
  validateBTW();
  if (!vatValidation.value.isValid) {
    // Translate the error message with parameters if available
    const errorMessage = vatValidation.value.error
      ? t(vatValidation.value.error, vatValidation.value.errorParams || {})
      : t('auth.invalidVatNumber');
    await notificationStore.error(t('auth.vatValidationFailed'), errorMessage);
    return;
  }

  try {
    // Prepare registration data - form is already in snake_case format
    const registrationData = {
      email: registerForm.value.email,
      password: registerForm.value.password,
      confirm_password: registerForm.value.confirmPassword,
      company_name: registerForm.value.company_name,
      first_name: registerForm.value.first_name,
      last_name: registerForm.value.last_name,
      btw_number: registerForm.value.btw_number.replace(/\s/g, '').toUpperCase(),
      phone: registerForm.value.phone,
      address: {
        street: registerForm.value.address.street,
        house_number: registerForm.value.address.house_number,
        postal_code: registerForm.value.address.postal_code,
        city: registerForm.value.address.city,
        country: registerForm.value.address.country,
      },
    };

    await authStore.register(registrationData);

    // Small delay to ensure all registration processes complete
    await new Promise((resolve) => setTimeout(resolve, 200));

    router.push('/');
    // Reset form
    registerForm.value = {
      first_name: '',
      last_name: '',
      company_name: '',
      email: '',
      password: '',
      confirmPassword: '',
      phone: '',
      btw_number: '',
      address: {
        street: '',
        house_number: '',
        postal_code: '',
        city: '',
        country: 'Belgium',
      },
    };
    vatValidation.value = { isValid: true };
  } catch (error) {
    // Error notifications are now handled by the auth store
    console.error('Registration error:', error);
  }
};
</script>
