<template>
  <form class="grid min-w-0 gap-4 sm:grid-cols-2" :aria-busy="saving" @submit.prevent="saveProfile">
    <label
      v-for="field in editable"
      :key="field.key"
      class="grid min-w-0 gap-1.5 text-sm font-medium text-secondary-800"
    >
      {{ $t(field.label) }}
      <input
        v-model="draft[field.key]"
        :name="field.key"
        :disabled="saving"
        :type="field.key === 'phone' ? 'tel' : 'text'"
        class="min-h-11 w-full min-w-0 scroll-mt-36 rounded-lg border border-secondary-300 px-3 py-2 text-base font-normal text-secondary-900 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
        maxlength="140"
      />
    </label>
    <p
      v-if="error"
      role="alert"
      class="rounded-lg bg-danger-50 p-3 text-sm text-danger-700 sm:col-span-2"
    >
      {{ error }}
    </p>
    <div class="flex flex-wrap gap-3 border-t border-secondary-200 pt-4 sm:col-span-2">
      <button
        :disabled="saving"
        class="min-h-11 rounded-lg bg-primary-700 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-800 disabled:opacity-60"
      >
        {{ $t(saving ? 'common.actions.loading' : 'common.actions.save') }}
      </button>
      <button
        type="button"
        class="min-h-11 rounded-lg border border-secondary-300 px-4 py-2 text-sm font-medium text-secondary-700 hover:bg-secondary-50 disabled:opacity-60"
        :disabled="saving"
        @click="emit('close')"
      >
        {{ $t('common.actions.cancel') }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { UserProfile } from '../types';

const props = defineProps<{
  profile: UserProfile;
  editCompany: boolean;
  save: (fields: Record<string, string>) => Promise<void>;
}>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const saving = ref(false);
const error = ref('');
const fields = [
  { key: 'first_name', label: 'auth.firstName' },
  { key: 'last_name', label: 'auth.lastName' },
  { key: 'phone', label: 'auth.phone' },
  { key: 'company_name', label: 'auth.companyName' },
  { key: 'btw_number', label: 'profile.fields.btwNumber' },
  { key: 'address_street', label: 'auth.street' },
  { key: 'address_house_number', label: 'auth.houseNumber' },
  { key: 'address_city', label: 'auth.city' },
  { key: 'address_postal_code', label: 'auth.postalCode' },
  { key: 'address_country', label: 'profile.countryCode' },
] as const;
const editable = computed(() =>
  fields.filter(
    (field) => props.editCompany || ['first_name', 'last_name', 'phone'].includes(field.key)
  )
);
const draft = ref<Record<string, string>>(
  Object.fromEntries(editable.value.map(({ key }) => [key, props.profile[key] || '']))
);

async function saveProfile() {
  const values: Record<string, string> = {};
  for (const { key } of editable.value) {
    const value = draft.value[key];
    if (typeof value === 'string' && value !== (props.profile[key] || '')) values[key] = value;
  }
  saving.value = true;
  error.value = '';
  try {
    if (Object.keys(values).length) await props.save(values);
    emit('close');
  } catch {
    error.value = t('profile.editError');
  } finally {
    saving.value = false;
  }
}
</script>
