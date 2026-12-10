<template>
  <AdminDialog
    v-if="isOpen"
    :title="t(isEditing ? 'management.editCategory' : 'management.newCategory')"
    :busy="isSubmitting"
    @close="emit('close')"
  >
    <form id="admin-category" class="grid gap-4" @submit.prevent="handleSubmit">
      <label class="admin-label"
        >{{ t('management.name')
        }}<input v-model="form.name" type="text" required autofocus class="admin-input"
      /></label>
      <label class="admin-label"
        >{{ t('management.description')
        }}<textarea v-model="form.description" rows="3" class="admin-input" />
      </label>
      <label class="admin-label">
        {{ t('management.parent') }}
        <select v-model="form.parent_id" class="admin-input">
          <option value="">{{ t('management.noParent') }}</option>
          <option v-for="cat in availableParents" :key="cat.id" :value="cat.id">
            {{ cat.name }}
          </option>
        </select>
      </label>
      <ImageUpload
        v-model="categoryImages"
        :max-images="1"
        :max-file-size="5"
        @uploading="uploading = $event"
      />
      <label class="flex items-center gap-2 text-sm font-medium"
        ><input
          :checked="Boolean(form.is_active)"
          type="checkbox"
          class="size-4 accent-primary-700"
          @change="form.is_active = ($event.target as HTMLInputElement).checked"
        />{{ t('common.status.active') }}</label
      >
    </form>
    <template #actions>
      <p v-if="saveFailed" class="admin-alert w-full" role="alert">
        {{ t('management.saveError') }}
      </p>
      <button type="button" class="admin-btn" :disabled="isSubmitting" @click="emit('close')">
        {{ t('common.actions.cancel') }}
      </button>
      <button
        form="admin-category"
        type="submit"
        class="admin-primary"
        :disabled="isSubmitting || uploading"
      >
        {{ t(isSubmitting ? 'management.saving' : 'common.actions.save') }}
      </button>
    </template>
  </AdminDialog>
</template>
<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import AdminDialog from './AdminDialog.vue';
import { useAuthStore } from '../../stores/auth';
import { useCategoryStore } from '../../stores/categories';
import ImageUpload from './ImageUpload.vue';
import type { Category } from '../../types/category';

interface Props {
  isOpen: boolean;
  category?: Category | null;
  categories: Category[];
}

interface Emits {
  (e: 'close'): void;
  (e: 'saved'): void;
}

const { t } = useI18n();
const saveFailed = ref(false);
const uploading = ref(false);
const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const authStore = useAuthStore();
const categoryStore = useCategoryStore();

// Form state
const form = ref({
  name: '',
  description: '',
  parent_id: '',
  image_url: '',
  is_active: true as boolean | Category['is_active'],
});

const categoryImages = ref<string[]>([]);
const isSubmitting = ref(false);

// Computed
const isEditing = computed(() => !!props.category);

const availableParents = computed(() => {
  // Exclude current category and its descendants to prevent circular references
  if (!isEditing.value) {
    return props.categories.filter((cat) => cat.is_active);
  }

  return props.categories.filter(
    (cat) => cat.is_active && cat.id !== props.category?.id && cat.parent_id !== props.category?.id
  );
});

// Methods
const resetForm = () => {
  form.value = {
    name: '',
    description: '',
    parent_id: '',
    image_url: '',
    is_active: true,
  };
  categoryImages.value = [];
};

const handleSubmit = async () => {
  if (isSubmitting.value || uploading.value) return;
  saveFailed.value = false;

  // Proactively check if session is still valid before starting submission
  // This provides better UX by preventing failed requests or unexpected redirects
  // while the "Saving..." state is active.
  if (!authStore.isTokenValid(authStore.accessToken)) {
    const refreshed = await authStore.refreshAccessToken();
    if (!refreshed) {
      alert(t('management.expired'));
      isSubmitting.value = false;
      emit('close');
      return;
    }
  }

  isSubmitting.value = true;

  try {
    // Build category data object, only including fields with actual values
    const categoryData: any = {
      name: form.value.name.trim(),
      is_active: form.value.is_active,
    };

    // Only add optional fields if they have values
    if (form.value.description && form.value.description.trim()) {
      categoryData.description = form.value.description.trim();
    }

    if (form.value.parent_id && form.value.parent_id.trim()) {
      categoryData.parent_id = form.value.parent_id.trim();
    }

    // Use uploaded image if available, otherwise fall back to imageUrl field (backward compatibility)
    if (categoryImages.value.length > 0) {
      categoryData.image_url = categoryImages.value[0];
    } else if (form.value.image_url && form.value.image_url.trim()) {
      categoryData.image_url = form.value.image_url.trim();
    }

    if (isEditing.value && props.category) {
      await categoryStore.updateCategory(props.category.id, categoryData);
    } else {
      await categoryStore.addCategory(categoryData);
    }

    emit('saved');
  } catch {
    saveFailed.value = true;
  } finally {
    isSubmitting.value = false;
  }
};

// Watch for category changes to populate form
watch(
  () => props.category,
  (newCategory) => {
    if (newCategory) {
      form.value = {
        name: newCategory.name,
        description: newCategory.description || '',
        parent_id: newCategory.parent_id || '',
        image_url: newCategory.image_url || '',
        is_active: newCategory.is_active,
      };
      // Set category images array if there's an existing image
      categoryImages.value = newCategory.image_url ? [newCategory.image_url] : [];
    } else {
      resetForm();
    }
  },
  { immediate: true }
);

// Remove slug generation watcher since we no longer use slugs

// Reset form when modal opens
watch(
  () => props.isOpen,
  (isOpen) => {
    saveFailed.value = false;
    uploading.value = false;
    if (isOpen && !props.category) {
      resetForm();
    }
  }
);
</script>
