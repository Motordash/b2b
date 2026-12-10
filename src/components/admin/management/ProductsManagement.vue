<template>
  <section ref="section" :aria-label="t('management.products')">
    <ProductForm
      v-if="showAddForm || editingProduct"
      :product="editingProduct"
      :erp-managed-stock="erpManagedStock"
      @cancel="cancelForm"
      @save="handleSave"
    />
    <div v-else class="admin-panel">
      <AdminToolbar
        v-model="search"
        :placeholder="t('management.searchProducts')"
        :maxlength="140"
        :active="Boolean(category || stock)"
      >
        <label class="admin-label sm:max-w-60">
          {{ t('management.category') }}
          <select v-model="category" class="admin-input">
            <option value="">{{ t('management.allCategories') }}</option>
            <option v-for="item in categoryStore.categories" :key="item.id" :value="item.id">
              {{ item.name }}
            </option>
          </select>
        </label>
        <label class="admin-label">
          {{ t('management.stock') }}
          <select v-model="stock" class="admin-input">
            <option value="">{{ t('management.allProducts') }}</option>
            <option value="in">{{ t('management.inStock') }}</option>
            <option value="out">{{ t('management.outOfStock') }}</option>
          </select>
        </label>
        <button v-if="search || category || stock" type="button" class="admin-quiet" @click="clear">
          {{ t('management.clear') }}
        </button>
        <template #actions
          ><button
            type="button"
            class="admin-primary"
            :disabled="busy || loading"
            @click="showAddForm = true"
          >
            <PlusIcon class="size-4" aria-hidden="true" />{{ t('management.newProduct') }}
          </button></template
        >
      </AdminToolbar>
      <p
        v-if="categoryStore.error"
        class="admin-alert m-4 flex flex-wrap items-center justify-between gap-2"
        role="alert"
      >
        {{ t('categories.error')
        }}<button type="button" class="admin-btn" @click="loadCategories">
          {{ t('categories.tryAgain') }}
        </button>
      </p>
      <div ref="results" class="admin-results" tabindex="-1" :aria-busy="loading || busy">
        <Pagination
          v-if="total > pageSize && !failed"
          compact
          class="admin-page-top"
          :page="page"
          :page-size="pageSize"
          :total="total"
          :busy="loading || busy"
          @change="goToPage"
        />
        <div
          v-if="failed || detailFailed"
          role="alert"
          class="admin-alert m-4 flex flex-wrap items-center justify-between gap-2"
        >
          {{ t('management.catalogError') }}
          <button
            type="button"
            class="admin-btn"
            @click="
              detailFailed = false;
              refresh();
            "
          >
            {{ t('categories.tryAgain') }}
          </button>
        </div>
        <p v-if="loading" role="status" class="admin-message">{{ t('common.actions.loading') }}</p>
        <p v-else-if="!failed && !visible.length" class="admin-message" role="status">
          {{ t('management.noProducts') }}
        </p>
        <table v-else-if="!failed" class="admin-table" :aria-label="t('management.products')">
          <thead>
            <tr>
              <th scope="col">{{ t('management.article') }}</th>
              <th scope="col">{{ t('management.category') }}</th>
              <th scope="col">{{ t('management.stock') }}</th>
              <th scope="col" class="text-right">{{ t('management.b2bPrice') }}</th>
              <th scope="col" class="text-right">
                <span class="sr-only">{{ t('management.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="product in visible" :key="product.id">
              <th scope="row" class="admin-wide text-left">
                <div class="flex items-center gap-3">
                  <AdminThumbnail :src="product.image_url" />
                  <div class="min-w-0">
                    <button
                      type="button"
                      class="text-left font-semibold text-secondary-900 hover:underline"
                      :disabled="busy"
                      @click="editProduct(product)"
                    >
                      {{ product.name }}
                    </button>
                    <p class="mt-0.5 font-mono text-xs font-normal text-secondary-500">
                      {{ product.b2b_sku || product.part_number || '—' }}
                    </p>
                  </div>
                </div>
              </th>
              <td class="admin-wide" :data-label="t('management.category')">
                {{ categoryNames.get(product.category_id ?? '') || product.category_id || '—' }}
              </td>
              <td :data-label="t('management.stock')">
                <span
                  class="admin-badge"
                  :class="
                    stockOf(product) > 0
                      ? 'bg-success-50 text-success-700'
                      : 'bg-danger-50 text-danger-700'
                  "
                  >{{ stockOf(product) > 0 ? stockOf(product) : t('management.outOfStock') }}</span
                >
              </td>
              <td
                class="text-right font-semibold whitespace-nowrap text-secondary-900"
                :data-label="t('management.b2bPrice')"
              >
                {{ formatPrice(product.price) }}
                <s
                  v-if="product.original_price && product.original_price > product.price"
                  class="block text-xs font-normal text-secondary-500"
                  >{{ formatPrice(product.original_price) }}</s
                >
              </td>
              <td class="admin-wide">
                <div class="admin-row-actions flex flex-wrap items-center justify-end gap-1">
                  <button
                    type="button"
                    class="admin-btn"
                    :disabled="busy"
                    @click="editProduct(product)"
                  >
                    {{ t('common.actions.edit') }}
                  </button>
                  <button
                    type="button"
                    class="min-h-10 rounded-lg px-3 py-2 text-sm font-medium text-danger-700 hover:bg-danger-50"
                    :disabled="busy"
                    @click="
                      productToDelete = product;
                      deleteFailed = false;
                    "
                  >
                    {{ t('common.actions.delete') }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pagination
        v-if="!failed"
        class="admin-pagination"
        :page="page"
        :page-size="pageSize"
        :total="total"
        :page-sizes="pageSizes"
        :busy="loading || busy"
        @change="goToPage"
        @size-change="changeSize"
      />
    </div>
    <AdminDialog
      v-if="productToDelete"
      compact
      :title="t('common.actions.delete')"
      :busy="busy"
      @close="productToDelete = null"
    >
      <p class="text-sm">{{ t('management.deleteConfirm', { name: productToDelete.name }) }}</p>
      <p v-if="deleteFailed" class="admin-alert mt-3" role="alert">
        {{ t('management.deleteError') }}
      </p>
      <template #actions>
        <button type="button" :disabled="busy" class="admin-btn" @click="productToDelete = null">
          {{ t('common.actions.cancel') }}
        </button>
        <button type="button" :disabled="busy" class="admin-danger" @click="deleteProduct">
          {{ t('common.actions.delete') }}
        </button>
      </template>
    </AdminDialog>
  </section>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePriceFormatter } from '../../../utils/price';
import { PlusIcon } from '@heroicons/vue/24/outline';
import { useProductStore } from '../../../stores/products';
import { useCategoryStore } from '../../../stores/categories';
import type { Product, ProductWithRelations } from '../../../types';
import ProductForm from '../ProductForm.vue';
import AdminDialog from '../AdminDialog.vue';
import AdminToolbar from '../AdminToolbar.vue';
import AdminThumbnail from '../AdminThumbnail.vue';
import Pagination from '../../Pagination.vue';
import { pageSizes } from '../listing';
import { stockOf, useAdminProducts } from '../useAdminProducts';

const { t } = useI18n();
const productStore = useProductStore();
const section = useTemplateRef<HTMLElement>('section');
const categoryStore = useCategoryStore();
const {
  search,
  category,
  stock,
  visible,
  total,
  pageSize,
  page,
  goToPage,
  changeSize,
  clear,
  loading,
  failed,
  refresh,
  erpManagedStock,
} = useAdminProducts();
const categoryNames = computed(
  () => new Map(categoryStore.categories.map((item) => [item.id, item.name]))
);
const formatPrice = usePriceFormatter();
const showAddForm = ref(false);
const editingProduct = ref<ProductWithRelations | null>(null);
const productToDelete = ref<Product | null>(null);
const detailFailed = ref(false);
const deleteFailed = ref(false);
const busy = ref(false);

function loadCategories() {
  return categoryStore.fetchCategories({ is_active: false });
}
onMounted(() => {
  void refresh();
  void loadCategories();
});

function cancelForm() {
  showAddForm.value = false;
  editingProduct.value = null;
}

function handleSave() {
  cancelForm();
  void refresh();
}

async function editProduct(product: Product) {
  if (busy.value) return;
  detailFailed.value = false;
  busy.value = true;
  try {
    const fullProduct = await productStore.getProductById(product.id);
    if (fullProduct) {
      editingProduct.value = fullProduct;
      if (section.value?.isConnected) window.scrollTo({ top: 0 });
    } else detailFailed.value = true;
  } catch {
    detailFailed.value = true;
  } finally {
    busy.value = false;
  }
}

async function deleteProduct() {
  if (!productToDelete.value || busy.value) return;
  busy.value = true;
  deleteFailed.value = false;
  try {
    await productStore.deleteProduct(productToDelete.value.id);
    productToDelete.value = null;
    await refresh();
  } catch {
    deleteFailed.value = true;
  } finally {
    busy.value = false;
  }
}
</script>
