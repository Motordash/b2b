<template>
  <section class="space-y-4" aria-labelledby="channel-stock-heading">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <h2 id="channel-stock-heading" class="text-2xl font-bold text-gray-900">Voorraadverdeling</h2>
      <button type="button" class="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50" :disabled="loading || saving" @click="loadPage()">
        Vernieuwen
      </button>
    </div>

    <div class="grid gap-3 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-2">
      <label class="text-sm font-medium text-gray-700">
        Artikel zoeken
        <input v-model="search" type="search" maxlength="100" placeholder="Naam, TP-code of Shopify-variant" class="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-normal text-gray-900 focus:border-primary-600 focus:outline-none focus:ring-1 focus:ring-primary-600" />
      </label>
      <label class="text-sm font-medium text-gray-700">
        Verkoopvoorraad
        <select v-model="filter" class="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-normal text-gray-900">
          <option value="">Alle verdelingen</option>
          <option v-for="(label, mode) in labels" :key="mode" :value="mode">{{ label }}</option>
        </select>
      </label>
    </div>

    <p v-if="notice" role="status" class="rounded-md bg-primary-50 px-3 py-2 text-sm text-primary-900">{{ notice }}</p>
    <p v-if="error" role="alert" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{{ error }}</p>
    <p v-if="loading && !items.length" role="status" class="rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600">
      Artikelen laden…
    </p>
    <p v-else-if="!items.length && !error" class="rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600">
      Geen artikelen gevonden.
    </p>

    <div v-if="items.length" class="overflow-x-auto rounded-lg border border-gray-200 bg-white" :aria-busy="loading">
      <table class="w-full min-w-[750px] text-left text-sm">
        <thead class="border-b border-gray-200 bg-gray-50 text-gray-600">
          <tr>
            <th scope="col" class="px-4 py-3 font-semibold">Artikel</th>
            <th scope="col" class="px-4 py-3 font-semibold">Fysiek</th>
            <th scope="col" class="px-4 py-3 font-semibold">Verdeling</th>
            <th scope="col" class="px-4 py-3 font-semibold">B2B / B2C</th>
            <th scope="col" class="px-4 py-3"><span class="sr-only">Acties</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-for="row in items" :key="row.item">
            <th scope="row" class="px-4 py-3 align-top font-medium text-gray-900">
              {{ row.label }}
              <span class="mt-1 block text-xs font-normal text-gray-500">{{ row.item }}</span>
              <span v-if="!row.listed_b2b" class="mt-1 block text-xs font-normal text-gray-500">Buiten het B2B-aanbod</span>
            </th>
            <td class="px-4 py-3 align-top tabular-nums text-gray-700">{{ row.physical ?? '—' }}</td>
            <td class="px-4 py-3 align-top">
              <div v-if="draft?.item === row.item" class="flex items-center gap-2">
                <select v-model="draft.mode" :aria-label="`Verdeling voor ${row.item}`" class="rounded-md border border-gray-300 bg-white px-2 py-1.5">
                  <option v-for="(label, mode) in labels" :key="mode" :value="mode">{{ label }}</option>
                </select>
                <input v-if="needsValue(draft.mode)" v-model.number="draft.value" type="number" min="0" step="1" :max="draft.mode === 'B2B_PERCENT' ? 100 : 1000000" :aria-label="draft.mode === 'B2B_PERCENT' ? 'B2B-percentage' : 'Aantal stuks voor B2B'" class="w-20 rounded-md border border-gray-300 px-2 py-1.5" @keydown.enter="save(row)" />
              </div>
              <template v-else>
                <span class="font-medium text-gray-900">{{ labels[row.mode] ?? row.mode }}</span>
                <span v-if="needsValue(row.mode)" class="ml-1 text-gray-600">{{ row.value }}{{ row.mode === 'B2B_PERCENT' ? '%' : ' stuks' }}</span>
              </template>
              <span v-if="row.state !== 'active'" class="mt-1 block text-xs text-amber-800">
                {{ row.state === 'pending' ? 'Wacht op Shopify' : 'Shopify-publicatie nog niet ingericht' }}
              </span>
            </td>
            <td class="px-4 py-3 align-top tabular-nums text-gray-700">
              <span v-if="row.mode === 'SHARED' && row.b2b !== null">{{ row.b2b }} gedeeld</span>
              <span v-else>{{ row.b2b ?? '—' }} / {{ row.b2c ?? '—' }}</span>
            </td>
            <td class="whitespace-nowrap px-4 py-3 text-right align-top">
              <template v-if="draft?.item === row.item">
                <button type="button" class="rounded-md bg-primary-700 px-3 py-1.5 font-medium text-white hover:bg-primary-800 disabled:opacity-50" :disabled="saving || !validDraft" @click="save(row)">Opslaan</button>
                <button type="button" class="ml-2 py-1.5 text-gray-600 hover:text-gray-900" :disabled="saving" @click="draft = null">Annuleren</button>
              </template>
              <template v-else>
                <button type="button" class="rounded-md border border-gray-300 px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50" :disabled="saving || loading" :aria-label="`Wijzig ${row.item}`" @click="edit(row)">Wijzigen</button>
                <button v-if="row.state === 'pending'" type="button" class="ml-2 text-primary-700 underline hover:text-primary-900 disabled:opacity-50" :disabled="saving || loading" @click="save(row, true)">Opnieuw publiceren</button>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <nav v-if="history.length || next" class="flex justify-end gap-2" aria-label="Artikelenpagina's">
      <button type="button" class="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:opacity-50" :disabled="!history.length || loading || saving" @click="previousPage">Vorige</button>
      <button type="button" class="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:opacity-50" :disabled="!next || loading || saving" @click="nextPage">Volgende</button>
    </nav>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { ChannelMode, ChannelPolicy, ChannelPolicyPage } from '@b2b/types';
import { useAuthStore } from '../../../stores/auth';

const emit = defineEmits<{ unsupported: [] }>();
const auth = useAuthStore();
const endpoint = `${import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174'}/api/commerce/operator/channel-stock`;
const labels: Record<ChannelMode, string> = {
  B2C_ONLY: 'Alleen B2C',
  SHARED: 'Gedeelde voorraad',
  B2B_PERCENT: 'Percentage voor B2B',
  B2B_UNITS: 'Vast aantal voor B2B',
};
const selectedItem = useRoute().query.item;
const search = ref(typeof selectedItem === 'string' ? selectedItem : '');
const filter = ref('');
const items = ref<ChannelPolicy[]>([]);
const next = ref<string | null>(null);
const after = ref('');
const history = ref<string[]>([]);
const loading = ref(false);
const saving = ref(false);
const notice = ref('');
const error = ref('');
const draft = ref<{item: string; mode: ChannelMode; value: number | string} | null>(null);
let request: AbortController | undefined;
let debounce: ReturnType<typeof setTimeout> | undefined;

function needsValue(mode: ChannelMode) {
  return mode === 'B2B_PERCENT' || mode === 'B2B_UNITS';
}

const validDraft = computed(() => {
  if (!draft.value) return false;
  const {mode, value} = draft.value;
  return !needsValue(mode) || (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= (mode === 'B2B_PERCENT' ? 100 : 1000000));
});

async function loadPage() {
  request?.abort();
  const active = new AbortController();
  request = active;
  loading.value = true;
  error.value = '';
  const params = new URLSearchParams({q: search.value.trim(), mode: filter.value, after: after.value});
  try {
    const response = await auth.authenticatedFetch(`${endpoint}?${params}`, {signal: active.signal});
    if (active.signal.aborted) return;
    if (response.status === 404) {
      emit('unsupported');
      return;
    }
    if (!response.ok) throw new Error('ERPNext kon de voorraadverdeling niet ophalen.');
    const page: ChannelPolicyPage = await response.json();
    if (active.signal.aborted) return;
    items.value = page.items;
    next.value = page.next;
    draft.value = null;
  } catch (problem) {
    if (!active.signal.aborted) error.value = problem instanceof Error ? problem.message : 'Laden mislukt.';
  } finally {
    if (request === active) loading.value = false;
  }
}

function previousPage() {
  after.value = history.value.pop() ?? '';
  void loadPage();
}

function nextPage() {
  if (!next.value) return;
  history.value.push(after.value);
  after.value = next.value;
  void loadPage();
}

function edit(row: ChannelPolicy) {
  error.value = '';
  notice.value = '';
  draft.value = {item: row.item, mode: row.mode, value: row.value};
}

async function save(row: ChannelPolicy, retry = false) {
  if (saving.value || (!retry && (!validDraft.value || draft.value?.item !== row.item))) return;
  const mode = retry ? row.mode : draft.value!.mode;
  const value = needsValue(mode) ? Number(retry ? row.value : draft.value!.value) : 0;
  saving.value = true;
  notice.value = '';
  error.value = '';
  try {
    const response = await auth.authenticatedFetch(`${endpoint}/${encodeURIComponent(row.item)}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({mode, value, revision: row.revision}),
    });
    if (response.status === 409) throw new Error('Dit artikel is intussen gewijzigd of heeft een lopende publicatie. Vernieuw de lijst.');
    if (response.status === 422) throw new Error('Controleer de verdeling en de ingevoerde waarde.');
    if (!response.ok) throw new Error('ERPNext kon het opslaan niet bevestigen. Vernieuw de lijst vóór je het opnieuw probeert.');
    const result: {item: ChannelPolicy} = await response.json();
    draft.value = null;
    const saved = result.item;
    if (filter.value && filter.value !== saved.mode) await loadPage();
    else items.value = items.value.map(item => item.item === saved.item ? saved : item);
    notice.value = `${saved.item} opgeslagen in ERPNext.${saved.state === 'active' ? '' : ' De verdeling wacht nog op Shopify.'}`;
  } catch (problem) {
    error.value = problem instanceof Error ? problem.message : 'Opslaan mislukt.';
  } finally {
    saving.value = false;
  }
}

watch([search, filter], () => {
  clearTimeout(debounce);
  request?.abort();
  history.value = [];
  after.value = '';
  debounce = setTimeout(() => { void loadPage(); }, 250);
});
onMounted(() => { void loadPage(); });
onUnmounted(() => { clearTimeout(debounce); request?.abort(); });
</script>
