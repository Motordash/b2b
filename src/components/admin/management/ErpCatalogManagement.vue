<template>
  <section class="space-y-4" :aria-label="t('management.products')">
    <div v-if="notice" class="admin-note" role="status">{{ notice }}</div>
    <div class="admin-panel">
      <div class="admin-toolbar">
        <label class="admin-label flex-1">
          {{ t('management.catalogSearch') }}
          <input
            v-model="query"
            type="search"
            class="admin-input"
            maxlength="100"
            :placeholder="t('management.searchHint')"
          />
        </label>
        <button type="button" class="admin-primary" :disabled="saving" @click="adding = true">
          <PlusIcon class="size-5" aria-hidden="true" />{{ t('management.addProduct') }}
        </button>
      </div>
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
                    :aria-label="t('management.editFor', { code: row.item_code })"
                    @click="edit(row)"
                  >
                    {{ t('common.actions.edit') }}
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

    <AddProductDialog v-if="adding" :editing="!!draft" @select="edit" @close="adding = false" />
    <AdminDialog
      v-if="draft"
      :title="
        t(
          !selected
            ? 'management.newProduct'
            : adding
              ? 'management.addToB2b'
              : 'management.editProduct'
        )
      "
      :busy="saving"
      @close="closeEditor"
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
        <div v-if="selected" class="flex items-center gap-3 rounded-lg bg-primary-50 p-3 text-sm">
          <AdminThumbnail :src="selected.image_url" />
          <div class="min-w-0">
            <p class="font-semibold">
              {{ selected.name }}
              <span class="font-mono text-xs font-normal text-secondary-600">{{
                selected.item_code
              }}</span>
            </p>
            <p v-if="adding" class="mt-1 text-primary-800">
              {{ t(selected.shopify_variant_id ? 'management.onlyB2b' : 'management.erpHint') }}
            </p>
          </div>
        </div>
        <fieldset :disabled="saving" class="grid min-w-0 gap-4 sm:grid-cols-2">
          <label class="admin-label"
            >{{ t('management.productName')
            }}<input v-model="draft.name" class="admin-input" name="name" required maxlength="140"
          /></label>
          <label class="admin-label"
            >{{ t('management.category') }}
            <select v-model="draft.category_id" class="admin-input">
              <option value="">
                {{ t(selected ? 'management.sourceCategory' : 'management.selectCategory') }}
              </option>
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
              name="price"
              placeholder="0,00"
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
              name="weight"
          /></label>
          <label class="admin-label sm:col-span-2"
            >{{ t('management.description')
            }}<textarea
              v-model="draft.description"
              class="admin-input"
              rows="4"
              name="description"
              maxlength="12000"
            />
          </label>
        </fieldset>
        <CatalogPhotos
          ref="photoEditor"
          v-model:checking="checkingPhotos"
          v-model="draft.images"
          :existing="!!selected"
          :disabled="saving"
        />
        <details class="border-t border-secondary-200 pt-3">
          <summary class="cursor-pointer text-sm font-medium">
            {{ t('management.specs') }}
            <span v-if="draft.specifications.length">({{ draft.specifications.length }})</span>
          </summary>
          <fieldset class="mt-3 min-w-0" :disabled="saving">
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
        </details>
        <label
          v-if="selected?.published"
          class="flex items-center gap-2 border-t border-secondary-200 pt-4 text-sm font-medium"
        >
          <input
            v-model="draft.published"
            type="checkbox"
            class="size-4 accent-primary-700"
            :disabled="saving"
          />
          {{ t('management.sell') }}
        </label>
        <p v-if="!draft.published" class="text-sm text-secondary-700">
          {{ t('management.unlistHint') }}
        </p>
      </form>
      <template #actions>
        <p v-if="readOnly" role="status" class="w-full text-sm text-secondary-600">
          {{ t('management.previewOnly') }}
        </p>
        <p v-if="error" role="alert" class="admin-alert w-full">{{ error }}</p>
        <button
          v-if="adding"
          type="button"
          class="admin-btn mr-auto"
          :disabled="saving"
          @click="draft = null"
        >
          <ArrowLeftIcon class="size-4" aria-hidden="true" />{{ t('management.back') }}
        </button>
        <button v-else type="button" class="admin-btn" :disabled="saving" @click="closeEditor">
          {{ t('common.actions.cancel') }}
        </button>
        <button
          form="admin-product"
          type="submit"
          class="admin-primary"
          :disabled="saving || readOnly || checkingPhotos"
        >
          {{
            t(
              saving
                ? 'management.saving'
                : adding
                  ? 'management.addToB2b'
                  : draft.published
                    ? 'common.actions.save'
                    : 'management.hideB2b'
            )
          }}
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
import { PlusIcon, XMarkIcon, ArrowLeftIcon } from '@heroicons/vue/24/outline';
import { useAuthStore } from '../../../stores/auth';
import AdminDialog from '../AdminDialog.vue';
import Pagination from '../../Pagination.vue';
import { useResultsFocus } from '../listing';
import { descriptionText } from '../../product/ProductDescription';
import { type Item, endpoint, pageSize, useCatalogPage } from './catalogPage';
import AddProductDialog from './AddProductDialog.vue';
import CatalogPhotos from './CatalogPhotos.vue';

type Draft = Pick<Item, 'name' | 'description' | 'specifications' | 'published'> & {
  weight: number | '';
  price: number | '';
  category_id: string;
  images: string[];
};

const auth = useAuthStore();
const { t } = useI18n();
const formatPrice = usePriceFormatter();
const { rows, total, page, query, loading, failed, refresh, changePage } = useCatalogPage(true);
const readOnly = document.getElementById('app')?.hasAttribute('data-portal-readonly');
const adding = ref(false);
const categories = ref<{ id: string; name: string }[]>([]);
const categoriesFailed = ref(false);
const saving = ref(false);
const error = ref('');
const notice = ref('');
const selected = ref<Item | null>(null);
const draft = ref<Draft | null>(null);
let original = '';
let requestId = '';
const { focusResults } = useResultsFocus();

const photoEditor = ref<InstanceType<typeof CatalogPhotos>>();
const checkingPhotos = ref(false);

async function goToPage(target: number) {
  await changePage(target);
  if (!loading.value) await focusResults();
}

function closeEditor() {
  draft.value = null;
  adding.value = false;
}

function galleryUrls(row: Item | null) {
  const gallery = (row?.images ?? []).map((image) =>
    typeof image === 'string' ? image : image.image_url
  );
  return [...new Set([row?.image_url ?? '', ...gallery].filter(Boolean))];
}

function edit(row: Item | null) {
  checkingPhotos.value = false;
  selected.value = row;
  error.value = notice.value = '';
  // Compare what the administrator sees. Never replace inherited markup or images on a price-only edit.
  draft.value = {
    category_id: row?.category_id ?? '',
    images: galleryUrls(row),
    name: row?.name ?? '',
    description: descriptionText(row?.description ?? ''),
    price: row?.price ?? '',
    weight: row?.weight ?? '',
    published: true,
    specifications: (row?.specifications ?? []).map((spec) => ({ ...spec })),
  };
  original = JSON.stringify({ ...draft.value, published: Boolean(row?.published) });
  requestId = crypto.randomUUID();
}

async function save() {
  if (!draft.value || saving.value || readOnly) return;
  if (!photoEditor.value || checkingPhotos.value) return;
  saving.value = true;
  error.value = notice.value = '';
  try {
    const images = await photoEditor.value.uploadPending().catch(() => {
      throw new Error(t('management.uploadError'));
    });
    const previous = JSON.parse(original) as Draft;
    const body: Record<string, unknown> = selected.value
      ? { item: selected.value.item_code, revision: selected.value.revision }
      : { request_id: requestId };
    for (const [field, value] of Object.entries({ ...draft.value, images })) {
      if (
        selected.value &&
        JSON.stringify(value) === JSON.stringify(previous[field as keyof Draft])
      )
        continue;
      if (field === 'price' && value === '') continue;
      if (field === 'images') body.image_url = images[0] ?? '';
      if (field === 'description') {
        // Product pages render HTML. Keep the administrator's new plain text literal.
        const text = document.createElement('div');
        text.textContent = draft.value.description;
        body.description = text.innerHTML.replace(/\n/g, '<br>');
      } else body[field] = field === 'weight' && value === '' ? null : value;
    }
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
    closeEditor();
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

watch(query, () => {
  notice.value = '';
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
