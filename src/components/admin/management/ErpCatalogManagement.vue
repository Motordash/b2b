<template>
  <section class="space-y-5">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-2xl font-bold">Producten</h2>
      <button class="primary" :disabled="saving" @click="edit(null)">Nieuw artikel</button>
    </header>
    <div class="flex flex-wrap gap-3">
      <label>Artikel zoeken<input v-model.trim="query" type="search" maxlength="100" placeholder="Naam, artikelcode of variant" /></label>
      <label>Aanbod<select v-model="filter"><option value="">Volledige catalogus</option><option value="true">Op de B2B-site</option><option value="false">Beschikbaar om te importeren</option></select></label>
    </div>
    <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
    <p v-if="notice" role="status" class="text-green-800">{{ notice }}</p>
    <form v-if="draft" class="space-y-4 rounded-lg border bg-white p-5" @submit.prevent="save">
      <h3 class="font-semibold">{{ selected ? selected.item_code : 'Nieuw artikel' }}</h3>
      <div class="grid gap-3 sm:grid-cols-2">
        <label>Productnaam<input v-model="draft.name" :placeholder="selected?.name" :required="!selected" maxlength="140" /></label>
        <label>B2B-prijs (€)<input v-model="draft.price" type="number" step="0.01" min="0.01" :required="draft.published" /></label>
        <label>Gewicht (kg)<input v-model="draft.weight" type="number" step="any" min="0" :placeholder="String(selected?.weight ?? '')" /></label>
        <label>Hoofdafbeelding (URL)<input v-model.trim="draft.image_url" type="url" :placeholder="selected?.image_url" /></label>
      </div>
      <label>Categorie<select v-model="draft.category_id"><option value="">Categorie van het bronartikel</option><option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option></select></label>
      <label>Omschrijving<textarea v-model="draft.description" rows="3" :placeholder="selected?.description" /></label>
      <label>Galerij (één afbeeldings-URL per regel)<textarea v-model="draft.gallery" rows="2" :placeholder="galleryUrls(selected).join('\n')" /></label>
      <fieldset>
        <legend class="text-sm font-medium">Specificaties</legend>
        <div v-for="(spec, i) in draft.specifications" :key="i" class="my-2 flex gap-2">
          <input v-model.trim="spec.spec_key" aria-label="Eigenschap" placeholder="Eigenschap" required />
          <input v-model.trim="spec.spec_value" aria-label="Waarde" placeholder="Waarde" required />
          <button type="button" aria-label="Eigenschap verwijderen" @click="draft.specifications.splice(i, 1)">×</button>
        </div>
        <button type="button" class="secondary" @click="draft.specifications.push({spec_key:'', spec_value:''})">Eigenschap toevoegen</button>
      </fieldset>
      <p v-if="selected" class="text-sm text-gray-600">Laat een afwijkende naam, omschrijving, afbeelding of gewicht leeg om de bronwaarde te gebruiken.</p>
      <label class="flex items-center gap-2"><input v-model="draft.published" type="checkbox" class="w-auto" /> Verkopen op de B2B-site</label>
      <div class="flex gap-2"><button class="primary" :disabled="saving">{{ saving ? 'Bezig…' : 'Opslaan' }}</button><button type="button" class="secondary" :disabled="saving" @click="draft = null">Sluiten</button></div>
    </form>
    <p v-if="loading" role="status">Artikelen laden…</p>
    <p v-else-if="!rows.length && !error">Geen artikelen gevonden.</p>
    <ul class="divide-y rounded-lg border bg-white" v-if="rows.length">
      <li v-for="row in rows" :key="row.item_code" class="flex items-center gap-3 px-4 py-3">
        <img v-if="row.image_url" :src="row.image_url" alt="" class="h-12 w-12 rounded object-contain" />
        <div class="min-w-0 flex-1"><strong>{{ row.name }}</strong><div class="text-sm text-gray-600">{{ row.item_code }} · {{ row.published ? 'Op B2B' : 'Buiten het B2B-aanbod' }}<span v-if="row.price != null"> · {{ euros.format(row.price) }}</span></div></div>
        <a class="secondary" :href="'/admin?tab=stock&amp;item=' + encodeURIComponent(row.item_code)" :aria-label="'Voorraad verdelen voor ' + row.item_code">Voorraad verdelen</a>
        <button class="secondary" :disabled="saving" @click="edit(row)">{{ row.published ? 'Bewerken' : 'Importeren' }}</button>
      </li>
    </ul>
    <nav v-if="total > pageSize" aria-label="Productpagina's" class="flex gap-3">
      <button class="secondary" :disabled="loading || !offset" @click="offset -= pageSize">Vorige</button>
      <button class="secondary" :disabled="loading || offset + pageSize >= total" @click="offset += pageSize">Volgende</button>
    </nav>
  </section>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useAuthStore } from '../../../stores/auth';

type Specification = {spec_key: string; spec_value: string};
type Fields = {name: string; description: string; image_url: string; weight: number | null; specifications: Specification[]};
type Item = Fields & {category_id?:string;images?: Array<string | {image_url:string}>;item_code: string; price: number | null; published: boolean; revision: string; overrides?: Partial<Fields> & {images?:string[] | null}};
type Draft = Omit<Fields, 'weight'> & {weight: number | ''; price: number | ''; published: boolean; category_id:string; gallery: string};

const auth = useAuthStore();
const endpoint = (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(/\/$/, '') + '/api/commerce/operator/catalog';
const euros = new Intl.NumberFormat('nl-BE', {style: 'currency', currency: 'EUR'});
const pageSize = 30;
const rows = ref<Item[]>([]);
const total = ref(0);
const categories = ref<{id:string; name:string}[]>([]);
const offset = ref(0);
const filter = ref('');
const query = ref('');
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const notice = ref('');
const selected = ref<Item | null>(null);
const draft = ref<Draft | null>(null);
let original = '';
let requestId = '';
let controller: AbortController | undefined;
let timer: ReturnType<typeof setTimeout>;

async function load() {
  controller?.abort();
  const current = new AbortController();
  controller = current;
  loading.value = true;
  error.value = '';
  try {
    const params = new URLSearchParams({q: query.value, offset: String(offset.value)});
    if (filter.value) params.set('published', filter.value);
    const response = await auth.authenticatedFetch(endpoint + '?' + params, {signal: current.signal});
    if (!response.ok) throw new Error();
    const page = await response.json();
    if (!current.signal.aborted) { rows.value = page.products; total.value = page.total; }
  } catch {
    if (!current.signal.aborted) error.value = 'De catalogus kan momenteel niet worden opgehaald.';
  } finally { if (!current.signal.aborted) loading.value = false; }
}

function galleryUrls(row: Item | null) {
  return (row?.images ?? []).map(image => typeof image === 'string' ? image : image.image_url);
}

function edit(row: Item | null) {
  selected.value = row;
  error.value = notice.value = '';
  const fields = row?.overrides;
  draft.value = {
    category_id: row?.category_id ?? '', gallery: fields?.images?.join('\n') ?? '',
    name: fields?.name ?? '', image_url: fields?.image_url ?? '', description: fields?.description ?? '',
    price: row?.price ?? '', weight: fields?.weight ?? '', published: row ? true : false,
    specifications: (row?.specifications ?? []).map(spec => ({...spec})),
  };
  original = JSON.stringify({...draft.value, published: Boolean(row?.published)});
  requestId = crypto.randomUUID();
}

async function save() {
  if (!draft.value || saving.value) return;
  const previous = JSON.parse(original) as Draft;
  const body: Record<string, unknown> = selected.value
    ? {item: selected.value.item_code, revision: selected.value.revision}
    : {request_id: requestId};
  for (const [field, value] of Object.entries(draft.value)) {
    if (selected.value && JSON.stringify(value) === JSON.stringify(previous[field as keyof Draft])) continue;
    if (field === 'price' && value === '') continue;
    if (field === 'gallery') body.images = String(value).split(/\r?\n/).map(url => url.trim()).filter(Boolean);
    else body[field] = field === 'weight' && value === '' ? null : value;
  }
  saving.value = true;
  error.value = notice.value = '';
  try {
    const response = await auth.authenticatedFetch(endpoint, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
    });
    if (response.status === 409) {
      await load();
      throw new Error('Het artikel is intussen gewijzigd. Heropen het vanuit de vernieuwde lijst.');
    }
    if (response.status === 422) throw new Error('Controleer de artikelgegevens en de B2B-prijs.');
    if (!response.ok) throw new Error('Opslaan kon niet worden bevestigd. Probeer opnieuw met hetzelfde formulier.');
    const saved = await response.json();
    draft.value = null;
    await load();
    notice.value = saved.product.name + (saved.product.published ? ' staat in het B2B-aanbod.' : ' is als concept opgeslagen.');
  } catch (problem) {
    if (problem instanceof Error) error.value = problem.message;
  } finally { saving.value = false; }
}

function schedule() {
  controller?.abort(); clearTimeout(timer);
  timer = setTimeout(load, 200);
}
watch([query, filter], () => { offset.value = 0; schedule(); });
watch(offset, schedule);
onMounted(async () => {
  void load();
  const url = endpoint.replace('/api/commerce/operator/catalog', '/api/categories');
  try {
    const result = await auth.authenticatedFetch(url);
    if (result.ok) categories.value = (await result.json()).categories;
  } catch { error.value = 'Categorieën konden niet geladen worden.'; }
});
onUnmounted(() => { clearTimeout(timer); controller?.abort(); });
</script>

<style scoped>
@reference "../../../style.css";
label { @apply block text-sm font-medium text-gray-700; }
input:not([type="checkbox"]), select, textarea { @apply mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900; }
.primary, .secondary { @apply rounded-md px-3 py-2 text-sm font-medium disabled:opacity-50; }
.primary { @apply bg-primary-700 text-white; }
.secondary { @apply border border-gray-300 bg-white text-gray-800; }
</style>
