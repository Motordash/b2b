<template>
  <section class="space-y-4" :aria-label="t('management.products')">
    <div v-if="notice" class="admin-note" role="status">{{ notice }}</div>
    <div class="admin-panel">
      <AdminToolbar
        v-model="query"
        :maxlength="100"
        :placeholder="t('management.catalogSearch')"
        :active="Boolean(filter)"
      >
        <label class="admin-label sm:max-w-xs">
          {{ t('management.assortment') }}
          <select v-model="filter" class="admin-input">
            <option value="">{{ t('management.catalogAll') }}</option>
            <option value="true">{{ t('management.catalogListed') }}</option>
            <option value="false">{{ t('management.catalogAvailable') }}</option>
          </select>
        </label>
        <button
          v-if="filter || query"
          type="button"
          class="admin-quiet"
          @click="
            filter = '';
            query = '';
          "
        >
          {{ t('management.clear') }}
        </button>
        <template #actions
          ><button type="button" class="admin-primary" :disabled="saving" @click="edit(null)">
            <PlusIcon class="size-4" aria-hidden="true" />{{ t('management.newProduct') }}
          </button></template
        >
      </AdminToolbar>
      <div ref="results" class="admin-results" tabindex="-1" :aria-busy="loading">
        <Pagination
          v-if="total > pageSize && !failed"
          compact
          class="admin-page-top"
          :page="page"
          :page-size="pageSize"
          :total="total"
          :busy="loading || saving"
          @change="goToPage"
        />
        <div
          v-if="failed"
          role="alert"
          class="admin-alert m-4 flex flex-wrap items-center justify-between gap-2"
        >
          {{ t('management.catalogError') }}
          <button type="button" class="admin-btn" @click="refresh">
            {{ t('categories.tryAgain') }}
          </button>
        </div>
        <div v-else-if="loading" class="admin-message" role="status">
          {{ t('common.actions.loading') }}
        </div>
        <div v-else-if="!rows.length" class="admin-message" role="status">
          {{ t('management.noProducts') }}
        </div>
        <table v-else class="admin-table" :aria-label="t('management.products')">
          <thead>
            <tr>
              <th scope="col">{{ t('management.article') }}</th>
              <th scope="col">{{ t('management.assortment') }}</th>
              <th scope="col" class="text-right">{{ t('management.b2bPrice') }}</th>
              <th scope="col" class="text-right">
                <span class="sr-only">{{ t('management.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.item_code">
              <th scope="row" class="admin-wide text-left">
                <div class="flex items-center gap-3">
                  <AdminThumbnail :src="row.image_url" />
                  <div class="min-w-0">
                    <button
                      type="button"
                      class="text-left font-semibold text-secondary-900 hover:text-primary-700 hover:underline"
                      :disabled="saving"
                      @click="edit(row)"
                    >
                      {{ row.name }}
                    </button>
                    <p class="mt-0.5 font-mono text-xs font-normal text-secondary-500">
                      {{ row.item_code }}
                    </p>
                  </div>
                </div>
              </th>
              <td class="md:whitespace-nowrap" :data-label="t('management.assortment')">
                <span
                  class="admin-badge"
                  :class="
                    row.published
                      ? 'bg-success-50 text-success-700'
                      : 'bg-secondary-100 text-secondary-600'
                  "
                >
                  <span class="size-1.5 rounded-full bg-current" aria-hidden="true"></span>
                  {{ t(row.published ? 'management.listed' : 'management.unlisted') }}
                </span>
              </td>
              <td
                class="text-right font-semibold whitespace-nowrap text-secondary-900"
                :data-label="t('management.b2bPrice')"
              >
                {{ row.price != null ? formatPrice(row.price) : '—' }}
              </td>
              <td class="admin-wide">
                <div
                  class="admin-row-actions flex flex-wrap items-center justify-between gap-1 md:justify-end"
                >
                  <RouterLink
                    class="admin-quiet"
                    :to="{ name: 'Admin', query: { tab: 'stock', item: row.item_code } }"
                    :aria-label="t('management.distributeFor', { code: row.item_code })"
                    >{{ t('management.distribute') }}</RouterLink
                  >
                  <button
                    type="button"
                    class="admin-btn"
                    :disabled="saving"
                    :aria-label="
                      t(row.published ? 'management.editFor' : 'management.importFor', {
                        code: row.item_code,
                      })
                    "
                    @click="edit(row)"
                  >
                    {{ t(row.published ? 'common.actions.edit' : 'management.import') }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pagination
        v-if="total && !failed"
        class="admin-pagination"
        :page="page"
        :page-size="pageSize"
        :total="total"
        :busy="loading || saving"
        @change="goToPage"
      />
    </div>

    <AdminDialog
      v-if="draft"
      :title="selected ? selected.item_code : t('management.newProduct')"
      :busy="saving"
      @close="draft = null"
    >
      <form id="admin-product" class="space-y-4" @submit.prevent="save">
        <div
          v-if="categoriesFailed"
          class="admin-alert flex flex-wrap items-center justify-between gap-2"
          role="alert"
        >
          {{ t('categories.error') }}
          <button type="button" class="admin-btn" @click="loadCategories">
            {{ t('categories.tryAgain') }}
          </button>
        </div>
        <p v-if="selected" class="rounded-lg bg-primary-50 p-3 text-sm text-primary-800">
          {{ t('management.inherit') }}
        </p>
        <fieldset :disabled="saving" class="grid min-w-0 gap-4 sm:grid-cols-2">
          <label class="admin-label"
            >{{ t('management.productName')
            }}<input
              v-model="draft.name"
              class="admin-input"
              :placeholder="selected?.name"
              :required="!selected"
              maxlength="140"
          /></label>
          <label class="admin-label"
            >{{ t('management.category') }}
            <select v-model="draft.category_id" class="admin-input">
              <option value="">{{ t('management.sourceCategory') }}</option>
              <option v-for="category in categories" :key="category.id" :value="category.id">
                {{ category.name }}
              </option>
              <option
                v-if="draft.category_id && !categories.some((c) => c.id === draft?.category_id)"
                :value="draft.category_id"
              >
                {{ draft.category_id }}
              </option>
            </select>
          </label>
          <label class="admin-label"
            >{{ t('management.b2bPrice') }} (€)<input
              v-model="draft.price"
              class="admin-input"
              type="number"
              inputmode="decimal"
              step="0.01"
              min="0.01"
              :required="draft.published"
          /></label>
          <label class="admin-label"
            >{{ t('management.weight') }} (kg)<input
              v-model="draft.weight"
              class="admin-input"
              type="number"
              inputmode="decimal"
              step="any"
              min="0"
              :placeholder="String(selected?.weight ?? '')"
          /></label>
          <label class="admin-label sm:col-span-2"
            >{{ t('management.description')
            }}<textarea
              v-model="draft.description"
              class="admin-input"
              rows="3"
              :placeholder="selected?.description"
            />
          </label>
          <label class="admin-label sm:col-span-2"
            >{{ t('management.imageUrl')
            }}<input
              v-model.trim="draft.image_url"
              class="admin-input"
              type="url"
              :placeholder="selected?.image_url"
          /></label>
          <label class="admin-label sm:col-span-2"
            >{{ t('management.gallery')
            }}<textarea
              v-model="draft.gallery"
              class="admin-input"
              rows="2"
              :placeholder="galleryUrls(selected).join('\n')"
            />
          </label>
        </fieldset>
        <fieldset class="min-w-0" :disabled="saving">
          <legend class="mb-2 text-sm font-medium">{{ t('management.specs') }}</legend>
          <div
            v-for="(spec, i) in draft.specifications"
            :key="i"
            class="mb-2 flex items-center gap-2"
          >
            <input
              v-model.trim="spec.spec_key"
              class="admin-input"
              :aria-label="t('management.property')"
              :placeholder="t('management.property')"
              required
            />
            <input
              v-model.trim="spec.spec_value"
              class="admin-input"
              :aria-label="t('management.value')"
              :placeholder="t('management.value')"
              required
            />
            <button
              type="button"
              class="admin-quiet"
              :aria-label="t('management.removeSpec')"
              @click="draft.specifications.splice(i, 1)"
            >
              <XMarkIcon class="size-4" aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            class="admin-btn"
            @click="draft.specifications.push({ spec_key: '', spec_value: '' })"
          >
            <PlusIcon class="size-4" aria-hidden="true" />{{ t('management.addSpec') }}
          </button>
        </fieldset>
        <label
          class="flex items-center gap-2 border-t border-secondary-200 pt-4 text-sm font-medium"
        >
          <input
            v-model="draft.published"
            type="checkbox"
            class="size-4 accent-primary-700"
            :disabled="saving"
          />{{ t('management.sell') }}
        </label>
      </form>
      <template #actions>
        <p v-if="error" role="alert" class="admin-alert w-full">{{ error }}</p>
        <button type="button" class="admin-btn" :disabled="saving" @click="draft = null">
          {{ t('common.actions.cancel') }}
        </button>
        <button form="admin-product" type="submit" class="admin-primary" :disabled="saving">
          {{ t(saving ? 'management.saving' : 'common.actions.save') }}
        </button>
      </template>
    </AdminDialog>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePriceFormatter } from '../../../utils/price';
import AdminThumbnail from '../AdminThumbnail.vue';
import { PlusIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { useAuthStore } from '../../../stores/auth';
import AdminToolbar from '../AdminToolbar.vue';
import AdminDialog from '../AdminDialog.vue';
import Pagination from '../../Pagination.vue';
import { useListRequest, useResultsFocus } from '../listing';

type Specification = { spec_key: string; spec_value: string };
type Fields = {
  name: string;
  description: string;
  image_url: string;
  weight: number | null;
  specifications: Specification[];
};
type Item = Fields & {
  category_id?: string;
  images?: Array<string | { image_url: string }>;
  item_code: string;
  price: number | null;
  published: boolean;
  revision: string;
  overrides?: Partial<Fields> & { images?: string[] | null };
};
type Draft = Omit<Fields, 'weight'> & {
  weight: number | '';
  price: number | '';
  published: boolean;
  category_id: string;
  gallery: string;
};

const auth = useAuthStore();
const endpoint =
  (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(/\/$/, '') +
  '/api/commerce/operator/catalog';
const { t } = useI18n();
const formatPrice = usePriceFormatter();
const pageSize = 30;
const rows = ref<Item[]>([]);
const total = ref(0);
const categories = ref<{ id: string; name: string }[]>([]);
const page = ref(1);
const filter = ref('');
const query = ref('');
const categoriesFailed = ref(false);
const saving = ref(false);
const error = ref('');
const notice = ref('');
const selected = ref<Item | null>(null);
const draft = ref<Draft | null>(null);
let original = '';
let requestId = '';
const { focusResults } = useResultsFocus();
const { loading, failed, refresh, schedule } = useListRequest(async (signal) => {
  // The operator API always returns a maximum of 30 rows and accepts offset only.
  const params = new URLSearchParams({
    q: query.value.trim(),
    offset: String((page.value - 1) * pageSize),
  });
  if (filter.value) params.set('published', filter.value);
  const response = await auth.authenticatedFetch(endpoint + '?' + params, { signal });
  if (!response.ok) throw new Error();
  const data = await response.json();
  if (signal.aborted) return;
  if (!Array.isArray(data?.products) || !Number.isSafeInteger(data.total) || data.total < 0)
    throw new Error();
  rows.value = data.products;
  total.value = data.total;
  const last = Math.max(1, Math.ceil(total.value / pageSize));
  if (page.value > last) {
    page.value = last;
    await refresh();
  }
});

async function goToPage(target: number) {
  page.value = target;
  await refresh();
  if (!loading.value) await focusResults();
}

function galleryUrls(row: Item | null) {
  return (row?.images ?? []).map((image) => (typeof image === 'string' ? image : image.image_url));
}

function edit(row: Item | null) {
  selected.value = row;
  error.value = notice.value = '';
  const fields = row?.overrides;
  draft.value = {
    category_id: row?.category_id ?? '',
    gallery: fields?.images?.join('\n') ?? '',
    name: fields?.name ?? '',
    image_url: fields?.image_url ?? '',
    description: fields?.description ?? '',
    price: row?.price ?? '',
    weight: fields?.weight ?? '',
    published: row ? true : false,
    specifications: (row?.specifications ?? []).map((spec) => ({ ...spec })),
  };
  original = JSON.stringify({ ...draft.value, published: Boolean(row?.published) });
  requestId = crypto.randomUUID();
}

async function save() {
  if (!draft.value || saving.value) return;
  const previous = JSON.parse(original) as Draft;
  const body: Record<string, unknown> = selected.value
    ? { item: selected.value.item_code, revision: selected.value.revision }
    : { request_id: requestId };
  for (const [field, value] of Object.entries(draft.value)) {
    if (selected.value && JSON.stringify(value) === JSON.stringify(previous[field as keyof Draft]))
      continue;
    if (field === 'price' && value === '') continue;
    if (field === 'gallery')
      body.images = String(value)
        .split(/\r?\n/)
        .map((url) => url.trim())
        .filter(Boolean);
    else body[field] = field === 'weight' && value === '' ? null : value;
  }
  saving.value = true;
  error.value = notice.value = '';
  try {
    const response = await auth.authenticatedFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.status === 409) {
      await refresh();
      throw new Error(t('management.catalogConflict'));
    }
    if (response.status === 422) throw new Error(t('management.catalogInvalid'));
    if (!response.ok) throw new Error(t('management.catalogUnconfirmed'));
    const saved = await response.json();
    draft.value = null;
    await refresh();
    notice.value = t(
      saved.product.published ? 'management.catalogPublished' : 'management.catalogDraft',
      { name: saved.product.name }
    );
  } catch (problem) {
    if (problem instanceof Error) error.value = problem.message;
  } finally {
    saving.value = false;
  }
}

watch([query, filter], () => {
  page.value = 1;
  notice.value = '';
  schedule();
});

async function loadCategories() {
  const url = endpoint.replace('/api/commerce/operator/catalog', '/api/categories');
  try {
    const result = await auth.authenticatedFetch(url);
    if (!result.ok) throw new Error();
    const data = await result.json();
    if (!Array.isArray(data?.categories)) throw new Error();
    categories.value = data.categories;
    categoriesFailed.value = false;
  } catch {
    categoriesFailed.value = true;
  }
}
onMounted(() => {
  void refresh();
  void loadCategories();
});
</script>
