<template>
  <form class="space-y-6" :aria-busy="loading" @submit.prevent="onSubmit">
    <fieldset class="space-y-4">
      <legend
        class="mb-3 w-full border-b border-secondary-200 pb-2 font-semibold text-secondary-900"
      >
        {{ $t('accountUi.contact') }}
      </legend>
      <!-- Name Fields -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label
            for="register-firstname"
            class="mb-1.5 block text-sm font-medium text-secondary-800"
          >
            {{ $t('auth.firstName') }}
          </label>
          <input
            id="register-firstname"
            v-model="form.first_name"
            autocomplete="given-name"
            type="text"
            required
            :disabled="loading"
            :placeholder="$t('auth.firstNamePlaceholder')"
            class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
          />
        </div>
        <div>
          <label
            for="register-lastname"
            class="mb-1.5 block text-sm font-medium text-secondary-800"
          >
            {{ $t('auth.lastName') }}
          </label>
          <input
            id="register-lastname"
            v-model="form.last_name"
            autocomplete="family-name"
            type="text"
            required
            :disabled="loading"
            :placeholder="$t('auth.lastNamePlaceholder')"
            class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
          />
        </div>
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <!-- Email -->
        <div>
          <label for="register-email" class="mb-1.5 block text-sm font-medium text-secondary-800">
            {{ $t('auth.businessEmail') }}
          </label>
          <input
            id="register-email"
            v-model="form.email"
            autocomplete="email"
            type="email"
            required
            :disabled="loading"
            :placeholder="$t('auth.businessEmailPlaceholder')"
            class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
          />
        </div>

        <!-- Phone -->
        <div>
          <label for="register-phone" class="mb-1.5 block text-sm font-medium text-secondary-800">
            {{ $t('auth.phone') }}
            <span class="text-secondary-600 font-normal">{{ $t('auth.phoneOptional') }}</span>
          </label>
          <input
            id="register-phone"
            v-model="form.phone"
            autocomplete="tel"
            type="tel"
            :disabled="loading"
            :placeholder="$t('auth.phonePlaceholder')"
            class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
          />
        </div>
      </div>
    </fieldset>
    <fieldset class="space-y-4">
      <legend
        class="mb-3 w-full border-b border-secondary-200 pb-2 font-semibold text-secondary-900"
      >
        {{ $t('accountUi.company') }}
      </legend>
      <!-- Company Name -->
      <div>
        <label for="register-company" class="mb-1.5 block text-sm font-medium text-secondary-800">
          {{ $t('auth.companyName') }}
        </label>
        <input
          id="register-company"
          v-model="form.company_name"
          autocomplete="organization"
          type="text"
          required
          :disabled="loading"
          :placeholder="$t('auth.companyNamePlaceholder')"
          class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
        />
      </div>

      <!-- BTW Number with enhanced styling -->
      <div>
        <label for="register-btw" class="mb-1.5 block text-sm font-medium text-secondary-800">
          {{ $t('profile.fields.btwNumber') }}
        </label>
        <input
          id="register-btw"
          v-model="form.btw_number"
          :aria-invalid="!!form.btw_number && !vatValidation.isValid"
          aria-describedby="register-vat-hint"
          type="text"
          required
          :disabled="loading"
          placeholder="BE0123456789"
          :class="[
            'min-h-11 w-full rounded-lg border px-3 py-2 text-base placeholder:text-secondary-500 focus:ring-2 focus:border-primary-500 disabled:bg-secondary-50',
            !vatValidation.isValid && form.btw_number
              ? 'border-red-300 focus:ring-red-500 bg-red-50'
              : 'border-secondary-300 focus:ring-primary-100',
          ]"
          @input="onVatInput"
        />
        <!-- BTW Validation Messages -->
        <div
          v-if="!vatValidation.isValid && form.btw_number"
          role="status"
          class="mt-2 p-3 bg-red-50 border border-red-200 rounded-lg"
        >
          <div class="flex items-start">
            <svg
              class="w-4 h-4 text-red-400 mt-0.5 mr-2 flex-shrink-0"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <div>
              <p class="text-sm text-danger-700 font-medium">
                {{
                  vatValidation.error
                    ? $t(vatValidation.error, vatValidation.errorParams || {})
                    : ''
                }}
              </p>
              <div v-if="vatValidation.format" class="text-xs text-danger-700 mt-1">
                {{ $t('auth.vatFormat', { format: vatValidation.format }) }}
              </div>
            </div>
          </div>
        </div>
        <div
          v-else-if="vatValidation.isValid && vatValidation.countryName"
          role="status"
          class="mt-2 p-3 bg-green-50 border border-green-200 rounded-lg"
        >
          <div class="flex items-center">
            <svg
              class="w-4 h-4 text-green-400 mr-2"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M5 13l4 4L19 7"
              />
            </svg>
            <p class="text-sm text-success-700 font-medium">
              {{ $t('auth.validVat', { country: vatValidation.countryName }) }}
            </p>
          </div>
        </div>
        <p id="register-vat-hint" class="mt-2 text-xs text-secondary-600">
          {{ $t('auth.vatHint') }}
        </p>
      </div>

      <!-- Address Section -->
    </fieldset>
    <fieldset class="space-y-4">
      <legend
        class="mb-3 w-full border-b border-secondary-200 pb-2 font-semibold text-secondary-900"
      >
        {{ $t('auth.address') }}
      </legend>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="sm:col-span-2">
          <label for="register-street" class="mb-1.5 block text-sm font-medium text-secondary-800">
            {{ $t('auth.street') }}
          </label>
          <input
            id="register-street"
            v-model="form.address.street"
            type="text"
            required
            :disabled="loading"
            :placeholder="$t('auth.streetPlaceholder')"
            class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
          />
        </div>
        <div>
          <label for="register-house" class="mb-1.5 block text-sm font-medium text-secondary-800">
            {{ $t('auth.houseNumber') }}
          </label>
          <input
            id="register-house"
            v-model="form.address.house_number"
            type="text"
            required
            :disabled="loading"
            :placeholder="$t('auth.houseNumberPlaceholder')"
            class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
          />
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label for="register-postal" class="mb-1.5 block text-sm font-medium text-secondary-800">
            {{ $t('auth.postalCode') }}
          </label>
          <input
            id="register-postal"
            v-model="form.address.postal_code"
            autocomplete="postal-code"
            type="text"
            required
            :disabled="loading"
            :placeholder="$t('auth.postalCodePlaceholder')"
            class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
          />
        </div>
        <div>
          <label for="register-city" class="mb-1.5 block text-sm font-medium text-secondary-800">
            {{ $t('auth.city') }}
          </label>
          <input
            id="register-city"
            v-model="form.address.city"
            autocomplete="address-level2"
            type="text"
            required
            :disabled="loading"
            :placeholder="$t('auth.cityPlaceholder')"
            class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
          />
        </div>
      </div>
      <div>
        <label for="register-country" class="mb-1.5 block text-sm font-medium text-secondary-800">
          {{ $t('auth.country') }}
        </label>
        <select
          id="register-country"
          v-model="form.address.country"
          autocomplete="country-name"
          required
          :disabled="loading"
          class="min-h-11 w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
        >
          <option v-for="country in countries" :key="country.value" :value="country.value">
            {{ country.name }}
          </option>
        </select>
      </div>
    </fieldset>
    <fieldset class="space-y-4">
      <legend
        class="mb-3 w-full border-b border-secondary-200 pb-2 font-semibold text-secondary-900"
      >
        {{ $t('accountUi.credentials') }}
      </legend>
      <!-- Password Fields -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label
            for="register-password"
            class="mb-1.5 block text-sm font-medium text-secondary-800"
          >
            {{ $t('auth.password') }}
          </label>
          <PasswordInput
            id="register-password"
            v-model="form.password"
            autocomplete="new-password"
            required
            minlength="6"
            :disabled="loading"
            :placeholder="$t('auth.passwordMin')"
          />
        </div>
        <div>
          <label for="register-confirm" class="mb-1.5 block text-sm font-medium text-secondary-800">
            {{ $t('auth.confirmPassword') }}
          </label>
          <PasswordInput
            id="register-confirm"
            v-model="form.confirmPassword"
            :aria-invalid="!!form.confirmPassword && !passwordsMatch"
            :aria-describedby="
              !passwordsMatch && form.confirmPassword ? 'password-error' : undefined
            "
            autocomplete="new-password"
            required
            :disabled="loading"
            :placeholder="$t('auth.confirmPasswordPlaceholder')"
          />
        </div>
      </div>
    </fieldset>

    <!-- Validation warnings -->
    <div
      v-if="!passwordsMatch && form.confirmPassword"
      id="password-error"
      role="status"
      class="p-3 bg-amber-50 border border-amber-200 rounded-lg"
    >
      <div class="flex items-center">
        <svg
          class="w-4 h-4 text-amber-400 mr-2"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        <p class="text-sm text-warning-800 font-medium">{{ $t('auth.passwordsDoNotMatch') }}</p>
      </div>
    </div>
    <div
      v-if="!vatValidation.isValid && form.btw_number"
      class="p-3 bg-red-50 border border-red-200 rounded-lg"
    >
      <div class="flex items-center">
        <svg
          class="w-4 h-4 text-red-400 mr-2"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        <p class="text-sm text-danger-700 font-medium">{{ $t('auth.validVatRequired') }}</p>
      </div>
    </div>
    <button
      type="submit"
      :disabled="loading || !canSubmit"
      class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-800 disabled:opacity-60"
    >
      <ArrowPathIcon v-if="loading" aria-hidden="true" class="size-4 animate-spin" />
      {{ $t(loading ? 'auth.creatingAccount' : 'auth.registerButton') }}
    </button>
  </form>
</template>

<script setup lang="ts">
import type { VATValidationResult } from '../../utils/vatValidation';

import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowPathIcon } from '@heroicons/vue/24/outline';
import PasswordInput from './PasswordInput.vue';

const { locale } = useI18n();
const countryOptions = [
  ['Belgium', 'BE'],
  ['Netherlands', 'NL'],
  ['Germany', 'DE'],
  ['France', 'FR'],
  ['Italy', 'IT'],
  ['Spain', 'ES'],
  ['Portugal', 'PT'],
  ['Austria', 'AT'],
  ['Luxembourg', 'LU'],
  ['Ireland', 'IE'],
  ['Denmark', 'DK'],
  ['Sweden', 'SE'],
  ['Finland', 'FI'],
  ['Poland', 'PL'],
  ['Czech Republic', 'CZ'],
  ['Slovakia', 'SK'],
  ['Hungary', 'HU'],
  ['Slovenia', 'SI'],
  ['Croatia', 'HR'],
  ['Bulgaria', 'BG'],
  ['Romania', 'RO'],
  ['Lithuania', 'LT'],
  ['Latvia', 'LV'],
  ['Estonia', 'EE'],
  ['Malta', 'MT'],
  ['Cyprus', 'CY'],
  ['Greece', 'GR'],
  ['Norway', 'NO'],
  ['Iceland', 'IS'],
] as const;
const countries = computed(() => {
  const names = new Intl.DisplayNames([locale.value], { type: 'region' });
  return countryOptions.map(([value, code]) => ({ value, name: names.of(code) || value }));
});

defineProps<{
  loading: boolean;
  vatValidation: VATValidationResult;
  canSubmit: boolean;
  passwordsMatch: boolean;
  form: any;
}>();

const emit = defineEmits(['update:form', 'vat-input', 'submit']);

const onVatInput = (event: Event) => {
  const target = event.target as HTMLInputElement;
  emit('vat-input', target.value);
};

const onSubmit = () => {
  emit('submit');
};
</script>
