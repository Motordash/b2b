<template>
  <div class="space-y-4">
    <div>
      <p class="mb-2 text-sm font-medium text-secondary-700">{{ t('management.images') }}</p>

      <!-- Upload Area -->
      <div
        class="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-gray-400 transition-colors"
        :class="{ 'border-primary-500 bg-primary-50': isDragOver }"
        @drop.prevent="handleDrop"
        @dragover.prevent="isDragOver = true"
        @dragleave.prevent="isDragOver = false"
      >
        <div v-if="!uploading" class="space-y-2">
          <svg
            class="mx-auto h-12 w-12 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
            />
          </svg>
          <div class="text-sm text-gray-600">
            <label
              :for="inputId"
              class="relative cursor-pointer bg-white rounded-md font-medium text-primary-600 hover:text-primary-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-primary-500"
            >
              <span>{{ t('management.upload') }}</span>
              <input
                :id="inputId"
                ref="fileInput"
                type="file"
                multiple
                accept="image/*"
                class="sr-only"
                @change="handleFileSelect"
              />
            </label>
            <span class="pl-1">{{ t('management.drag') }}</span>
          </div>
          <p class="text-xs text-gray-500">PNG, JPG, GIF · {{ maxFileSize }} MB</p>
        </div>

        <!-- Uploading State -->
        <div v-else role="status" class="space-y-4">
          <svg
            class="animate-spin mx-auto h-12 w-12 text-primary-600"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              class="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              stroke-width="4"
            ></circle>
            <path
              class="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            ></path>
          </svg>
          <p class="text-sm text-gray-600">{{ t('management.uploading') }}</p>
          <div class="w-full bg-gray-200 rounded-full h-2">
            <div
              class="bg-primary-600 h-2 rounded-full transition-all duration-300"
              :style="{ width: uploadProgress + '%' }"
            ></div>
          </div>
          <p class="text-xs text-gray-500">{{ uploadProgress }}%</p>
        </div>
      </div>
    </div>

    <!-- Image Preview Grid -->
    <div v-if="images.length > 0" class="grid grid-cols-2 md:grid-cols-4 gap-4">
      <div
        v-for="(image, index) in images"
        :key="index"
        class="relative group aspect-square bg-gray-100 rounded-lg overflow-hidden"
      >
        <img
          v-if="image.url && !unavailable.has(image.url)"
          :src="image.url"
          :alt="t('imageGallery.thumbnail', { index: index + 1 })"
          class="w-full h-full object-contain"
          @error="unavailable.add(image.url)"
        />

        <div v-else class="grid h-full place-items-center">
          <PhotoIcon
            class="size-7 text-secondary-400"
            :aria-label="t('imageGallery.thumbnail', { index: index + 1 })"
          />
        </div>

        <!-- Delete Button -->
        <button
          type="button"
          :aria-label="t('management.removeImage', { index: index + 1 })"
          class="absolute top-1 right-1 grid size-9 place-items-center rounded-full border border-secondary-200 bg-white text-danger-700 hover:bg-danger-50"
          @click="removeImage(index)"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>

        <!-- Primary Image Indicator -->
        <div
          v-if="index === 0"
          class="absolute bottom-2 left-2 bg-primary-600 text-white text-xs px-2 py-1 rounded"
        >
          {{ t('management.mainImage') }}
        </div>

        <!-- Set as Primary Button -->
        <button
          v-else
          type="button"
          class="absolute inset-x-1 bottom-1 rounded bg-secondary-900/85 px-1 py-2 text-xs text-white hover:bg-secondary-900"
          @click="setPrimaryImage(index)"
        >
          {{ t('management.setMain') }}
        </button>
      </div>
    </div>

    <!-- Error Messages -->
    <div v-if="errors.length > 0" role="alert" class="space-y-2">
      <div
        v-for="(error, index) in errors"
        :key="index"
        class="bg-red-50 border border-red-200 rounded-md p-3"
      >
        <p class="text-sm text-red-600">{{ error }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { PhotoIcon } from '@heroicons/vue/24/outline';

const { t } = useI18n();
const inputId = useId();
const unavailable = ref(new Set<string>());

interface ImageData {
  url: string; // Dit is de publieke R2 URL
}

interface Props {
  modelValue?: string[];
  maxImages?: number;
  maxFileSize?: number; // in MB
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: () => [],
  maxImages: 5,
  maxFileSize: 10,
});

const emit = defineEmits<{
  'update:modelValue': [urls: string[]];
  uploading: [busy: boolean];
}>();

const fileInput = ref<HTMLInputElement>();
const images = ref<ImageData[]>([]);
const uploading = ref(false);
const uploadProgress = ref(0);
const isDragOver = ref(false);
const errors = ref<string[]>([]);

// Haal de Worker URL op uit de environment variables, met fallback naar productie
const workerUrl =
  import.meta.env.VITE_CLOUDFLARE_WORKER_URL ||
  'https://b2b-image-handler.benkee-sauter.workers.dev';

// Initialiseer de component met bestaande afbeeldingen
watch(
  () => props.modelValue,
  (newUrls) => {
    if (newUrls && JSON.stringify(newUrls) !== JSON.stringify(images.value.map((img) => img.url))) {
      images.value = newUrls.map((url) => ({
        url,
      }));
    }
  },
  { immediate: true }
);

// Update de parent component wanneer de afbeeldingenlijst wijzigt
watch(
  images,
  (newImages) => {
    const urls = newImages.map((img) => img.url);
    if (JSON.stringify(props.modelValue) !== JSON.stringify(urls)) {
      emit('update:modelValue', urls);
    }
  },
  { deep: true }
);

const validateFiles = (files: File[]): { valid: File[]; errors: string[] } => {
  const validFiles: File[] = [];
  const fileErrors: string[] = [];

  files.forEach((file) => {
    if (!file.type.startsWith('image/')) {
      fileErrors.push(t('management.badImage', { name: file.name }));
      return;
    }
    if (file.size > props.maxFileSize * 1024 * 1024) {
      fileErrors.push(t('management.largeImage', { name: file.name, size: props.maxFileSize }));
      return;
    }
    if (images.value.length + validFiles.length >= props.maxImages) {
      fileErrors.push(t('management.maxImages', { number: props.maxImages }));
      // Stop met valideren als de limiet is bereikt
      return;
    }
    validFiles.push(file);
  });
  return { valid: validFiles, errors: fileErrors };
};

const uploadFiles = async (files: File[]) => {
  if (uploading.value) return;
  errors.value = [];
  const { valid: validFiles, errors: validationErrors } = validateFiles(files);
  if (validationErrors.length > 0) {
    errors.value = validationErrors;
  }
  if (validFiles.length === 0) return;

  uploading.value = true;
  emit('uploading', true);
  let completed = 0;
  uploadProgress.value = 0;

  try {
    const uploadPromises = validFiles.map(async (file) => {
      // Stap 1: Vraag een presigned URL aan bij de Cloudflare Worker
      const response = await fetch(`${workerUrl}/api/images`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to get an upload URL (status: ${response.status}): ${errorText}`);
      }

      const responseData = await response.json();

      // Extract data from the nested response structure
      const { uploadUrl, publicUrl } = responseData.data || {};

      if (!uploadUrl || !publicUrl) {
        throw new Error('Invalid response from worker: missing uploadUrl or publicUrl');
      }

      // Stap 2: Upload het bestand naar de ontvangen presigned URL
      const uploaded = await fetch(uploadUrl, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type },
      });

      if (!uploaded.ok) throw new Error();
      completed += 1;
      uploadProgress.value = Math.round((completed / validFiles.length) * 100);

      // Stap 3: Geef de permanente, publieke URL terug
      return {
        url: publicUrl,
      };
    });

    // Keep Save disabled until all uploads finish, even if one fails early.
    const results = await Promise.allSettled(uploadPromises);
    const uploadedImages = results.map((result) => {
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });
    images.value.push(...uploadedImages);
  } catch {
    errors.value.push(t('management.uploadError'));
  } finally {
    uploading.value = false;
    emit('uploading', false);
    if (fileInput.value) fileInput.value.value = '';
  }
};

const removeImage = async (index: number) => {
  images.value.splice(index, 1);
};

const setPrimaryImage = (index: number) => {
  if (index > 0) {
    const [primaryImage] = images.value.splice(index, 1);
    if (primaryImage) {
      images.value.unshift(primaryImage);
    }
  }
};

const handleFileSelect = (event: Event) => {
  const target = event.target as HTMLInputElement;
  if (target.files) {
    uploadFiles(Array.from(target.files));
  }
};

const handleDrop = (event: DragEvent) => {
  isDragOver.value = false;
  if (event.dataTransfer?.files) {
    uploadFiles(Array.from(event.dataTransfer.files));
  }
};
</script>
