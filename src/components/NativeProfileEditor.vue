<template>
<form class="grid gap-4 sm:grid-cols-2" @submit.prevent="saveProfile">
  <label v-for="field in editable" :key="field.key" class="grid gap-1 text-sm font-medium">
    {{ $t(field.label) }}
    <input v-model="draft[field.key]" :name="field.key" class="rounded-lg border border-gray-300 p-2" maxlength="140">
  </label>
  <p v-if="error" role="alert" class="sm:col-span-2 text-red-700">{{ error }}</p>
  <div class="sm:col-span-2 flex gap-4">
    <button :disabled="saving" class="rounded bg-primary-700 px-4 py-2 text-white">{{ $t('common.actions.save') }}</button>
    <button type="button" :disabled="saving" @click="emit('close')">{{ $t('common.actions.cancel') }}</button>
  </div>
</form>
</template>

<script setup lang="ts">
import {computed, ref} from 'vue';
import {useI18n} from 'vue-i18n';
import type {UserProfile} from '../types';

const props = defineProps<{profile: UserProfile; editCompany: boolean; save: (fields: Record<string, string>) => Promise<void>}>();
const emit = defineEmits<{close: []}>();
const {t} = useI18n();
const saving = ref(false);
const error = ref('');
const fields = [
  {key: 'first_name', label: 'auth.firstName'}, {key: 'last_name', label: 'auth.lastName'}, {key: 'phone', label: 'auth.phone'},
  {key: 'company_name', label: 'auth.companyName'}, {key: 'btw_number', label: 'profile.fields.btwNumber'},
  {key: 'address_street', label: 'auth.street'}, {key: 'address_house_number', label: 'auth.houseNumber'},
  {key: 'address_city', label: 'auth.city'}, {key: 'address_postal_code', label: 'auth.postalCode'},
  {key: 'address_country', label: 'profile.countryCode'},
] as const;
const editable = computed(() => fields.filter(field => props.editCompany ||
  ['first_name', 'last_name', 'phone'].includes(field.key)));
const draft = ref<Record<string,string>>(Object.fromEntries(editable.value.map(({key}) => [key, props.profile[key] || ''])));

async function saveProfile() {
  const values = Object.fromEntries(editable.value.filter(({key}) => draft.value[key] !== (props.profile[key] || ''))
    .map(({key}) => [key, draft.value[key]]));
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
