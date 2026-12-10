<template>
  <section class="admin-panel" :aria-label="t('management.categories')">
    <AdminToolbar
      v-model="searchTerm"
      :placeholder="t('management.categorySearch')"
      :active="Boolean(statusFilter)"
    >
      <label class="admin-label">
        {{ t('management.status') }}
        <select v-model="statusFilter" class="admin-input">
          <option value="">{{ t('management.allStatuses') }}</option>
          <option value="active">{{ t('common.status.active') }}</option>
          <option value="inactive">{{ t('common.status.inactive') }}</option>
        </select>
      </label>
      <button
        v-if="searchTerm || statusFilter"
        type="button"
        class="admin-quiet"
        @click="
          searchTerm = '';
          statusFilter = '';
        "
      >
        {{ t('management.clear') }}
      </button>
      <template #actions
        ><button type="button" class="admin-primary" @click="openModal()">
          <PlusIcon class="size-4" aria-hidden="true" />{{ t('management.newCategory') }}
        </button></template
      >
    </AdminToolbar>
    <div ref="results" tabindex="-1" class="admin-results" :aria-busy="categoryStore.isLoading">
      <Pagination
        v-if="total > pageSize && !categoryStore.error"
        compact
        class="admin-page-top"
        :page="page"
        :page-size="pageSize"
        :total="total"
        :busy="categoryStore.isLoading"
        @change="goToPage"
      />
      <div v-if="categoryStore.isLoading" class="admin-message" role="status">
        {{ t('categories.loading') }}
      </div>
      <div
        v-else-if="categoryStore.error"
        role="alert"
        class="admin-alert m-4 flex flex-wrap items-center justify-between gap-2"
      >
        {{ t('categories.error') }}
        <button type="button" class="admin-btn" @click="loadCategories">
          {{ t('categories.tryAgain') }}
        </button>
      </div>
      <div v-else-if="!visible.length" class="admin-message" role="status">
        {{ t('management.noCategories') }}
      </div>
      <table v-else class="admin-table" :aria-label="t('management.categories')">
        <thead>
          <tr>
            <th scope="col">{{ t('management.category') }}</th>
            <th scope="col">{{ t('management.parent') }}</th>
            <th scope="col">{{ t('management.position') }}</th>
            <th scope="col">{{ t('management.status') }}</th>
            <th scope="col" class="text-right">
              <span class="sr-only">{{ t('management.actions') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="category in visible" :key="category.id">
            <th scope="row" class="admin-wide text-left">
              <div class="flex items-center gap-3">
                <AdminThumbnail :src="category.image_url" />
                <div class="min-w-0">
                  <button
                    type="button"
                    class="text-left font-semibold text-secondary-900 hover:underline"
                    @click="openModal(category)"
                  >
                    {{ category.name }}
                  </button>
                  <p
                    v-if="category.description"
                    class="mt-0.5 line-clamp-2 max-w-md text-xs font-normal text-secondary-500"
                  >
                    {{ category.description }}
                  </p>
                </div>
              </div>
            </th>
            <td :data-label="t('management.parent')">
              {{ getParentName(category.parent_id || '') }}
            </td>
            <td :data-label="t('management.position')">{{ category.sort_order ?? '—' }}</td>
            <td>
              <span
                class="admin-badge"
                :class="
                  category.is_active
                    ? 'bg-success-50 text-success-700'
                    : 'bg-secondary-100 text-secondary-600'
                "
                >{{
                  t(category.is_active ? 'common.status.active' : 'common.status.inactive')
                }}</span
              >
            </td>
            <td class="admin-wide">
              <div class="admin-row-actions flex flex-wrap items-center justify-end gap-1">
                <button type="button" class="admin-btn" @click="openModal(category)">
                  {{ t('common.actions.edit') }}
                </button>
                <button
                  type="button"
                  class="min-h-10 rounded-lg px-3 py-2 font-medium text-danger-700 hover:bg-danger-50"
                  @click="
                    deleting = category;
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
      v-if="!categoryStore.error"
      class="admin-pagination"
      :page="page"
      :page-size="pageSize"
      :total="total"
      :page-sizes="pageSizes"
      :busy="categoryStore.isLoading"
      @change="goToPage"
      @size-change="changeSize"
    />
    <CategoryFormModal
      :is-open="isModalOpen"
      :category="editingCategory"
      :categories="categoryStore.categories"
      @close="closeModal"
      @saved="handleCategorySaved"
    />
    <AdminDialog
      v-if="deleting"
      compact
      :busy="busy"
      :title="t('common.actions.delete')"
      @close="deleting = null"
    >
      <p class="text-sm">{{ t('management.deleteConfirm', { name: deleting.name }) }}</p>
      <p v-if="deleteFailed" class="admin-alert mt-3" role="alert">
        {{ t('management.deleteError') }}
      </p>
      <template #actions>
        <button type="button" class="admin-btn" :disabled="busy" @click="deleting = null">
          {{ t('common.actions.cancel') }}
        </button>
        <button type="button" class="admin-danger" :disabled="busy" @click="confirmDelete">
          {{ t('common.actions.delete') }}
        </button>
      </template>
    </AdminDialog>
  </section>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { PlusIcon } from '@heroicons/vue/24/outline';
import Pagination from '../../Pagination.vue';
import AdminThumbnail from '../AdminThumbnail.vue';
import AdminToolbar from '../AdminToolbar.vue';
import AdminDialog from '../AdminDialog.vue';
import { pageSizes, useLocalPages } from '../listing';
import { useCategoryStore } from '../../../stores/categories';
import { useNotificationStore } from '../../../stores/notifications';
import type { Category } from '../../../types/category';
import CategoryFormModal from '../CategoryFormModal.vue';

const { t } = useI18n();
const categoryStore = useCategoryStore();
const notificationStore = useNotificationStore();

// Local state
const searchTerm = ref('');
const statusFilter = ref('');
const isModalOpen = ref(false);
const editingCategory = ref<Category | null>(null);

// Computed
const filteredCategories = computed(() => {
  let filtered = categoryStore.categories;

  // Apply search filter
  if (searchTerm.value) {
    const term = searchTerm.value.trim().toLowerCase();
    filtered = filtered.filter(
      (cat) =>
        cat.name.toLowerCase().includes(term) || cat.description?.toLowerCase().includes(term)
    );
  }

  // Apply status filter
  if (statusFilter.value === 'active') {
    filtered = filtered.filter((cat) => cat.is_active);
  } else if (statusFilter.value === 'inactive') {
    filtered = filtered.filter((cat) => !cat.is_active);
  }
  return filtered;
});

// Methods
const loadCategories = async () => {
  await categoryStore.fetchCategories({ is_active: false });
};

const getParentName = (parentId?: string) => {
  if (!parentId) return '-';
  const parent = categoryStore.categories.find((cat) => cat.id === parentId);
  return parent?.name || parentId;
};

const { page, pageSize, visible, total, goToPage, changeSize } = useLocalPages(filteredCategories, [
  searchTerm,
  statusFilter,
]);

const deleting = ref<Category | null>(null);
const busy = ref(false);
const deleteFailed = ref(false);

const openModal = (category?: Category) => {
  editingCategory.value = category || null;
  isModalOpen.value = true;
};

const closeModal = () => {
  isModalOpen.value = false;
  editingCategory.value = null;
};

const handleCategorySaved = () => {
  const editing = !!editingCategory.value;
  closeModal();
  void loadCategories();
  notificationStore.success(t(editing ? 'management.updated' : 'management.created'));
};

async function confirmDelete() {
  if (!deleting.value || busy.value) return;
  busy.value = true;
  deleteFailed.value = false;
  try {
    await categoryStore.deleteCategory(deleting.value.id);
    deleting.value = null;
    notificationStore.success(t('management.removed'));
  } catch {
    deleteFailed.value = true;
  } finally {
    busy.value = false;
  }
}

onMounted(loadCategories);
</script>
