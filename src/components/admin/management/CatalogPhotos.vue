<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { XMarkIcon, StarIcon, ArrowUpTrayIcon } from '@heroicons/vue/24/outline';
import AdminThumbnail from '../AdminThumbnail.vue';
import { uploadImage } from '../uploadImage';

const props = defineProps<{ existing: boolean; disabled: boolean }>();
const images = defineModel<string[]>({ required: true });
const { t } = useI18n();
const input = ref<HTMLInputElement>();
const checking = defineModel<boolean>('checking', { required: true });
const uploading = ref(false);
const dragging = ref(false);
const errors = ref<string[]>([]);
const formats = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const maxImages = 20;
const maxMB = 10;

// Keep files on this device until Save. A retry reuses any successful uploads.
const local = new Map<string, { file: File; uploaded?: string }>();
let closed = false;
function release(src: string) {
  if (local.delete(src)) URL.revokeObjectURL(src);
}
onBeforeUnmount(() => {
  closed = true;
  local.forEach((_, src) => release(src));
});
function remove(src: string) {
  images.value = images.value.filter((item) => item !== src);
  release(src);
  errors.value = [];
}

async function choose(files: FileList | null) {
  dragging.value = false;
  if (props.disabled || checking.value || !files?.length) return;
  const selected = Array.from(files);
  if (input.value) input.value.value = '';
  errors.value = [];
  checking.value = true;
  try {
    for (const file of selected) {
      if (images.value.length >= maxImages) {
        errors.value.push(t('management.maxImages', { number: maxImages }));
        break;
      }
      if (!formats.includes(file.type) || !file.size) {
        errors.value.push(t('management.photoInvalid', { name: file.name }));
        continue;
      }
      if (file.size > maxMB * 1024 * 1024) {
        errors.value.push(t('management.largeImage', { name: file.name, size: maxMB }));
        continue;
      }
      const src = URL.createObjectURL(file);
      local.set(src, { file });
      try {
        const preview = new Image();
        preview.src = src;
        await preview.decode();
        if (closed) return;
        images.value = [...images.value, src];
      } catch {
        release(src);
        if (closed) return;
        errors.value.push(t('management.photoInvalid', { name: file.name }));
      }
    }
  } finally {
    if (!closed) checking.value = false;
  }
}

async function uploadPending() {
  const urls: string[] = [];
  uploading.value = local.size > 0;
  try {
    for (const src of images.value) {
      const entry = local.get(src);
      if (entry) {
        // Never use the local filename as a public product identifier.
        entry.uploaded ??= await uploadImage(
          entry.file,
          'product.' + entry.file.type.split('/')[1]
        );
        urls.push(entry.uploaded);
      } else {
        urls.push(src);
      }
    }
    return urls;
  } finally {
    uploading.value = false;
  }
}
defineExpose({ uploadPending });
</script>
<template>
  <fieldset class="min-w-0" :disabled="disabled || checking">
    <legend class="mb-2 text-sm font-medium">{{ t('management.images') }}</legend>
    <div v-if="images.length" class="mb-2 flex flex-wrap gap-3">
      <div v-for="(photo, index) in images" :key="photo" class="relative">
        <button
          class="block rounded-lg"
          type="button"
          :aria-label="
            index === 0 ? t('management.mainImage') : t('management.setMain') + ' ' + (index + 1)
          "
          :aria-pressed="index === 0"
          :title="t(index === 0 ? 'management.mainImage' : 'management.setMain')"
          @click="images = [photo, ...images.filter((item) => item !== photo)]"
        >
          <AdminThumbnail :src="photo" />
          <StarIcon
            v-if="index === 0 && images.length > 1"
            class="absolute bottom-0 left-0 size-4 fill-primary-700 text-white"
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          class="absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full border border-secondary-200 bg-white text-secondary-600 hover:text-red-700"
          :aria-label="t('management.removeImage', { index: index + 1 })"
          @click="remove(photo)"
        >
          <XMarkIcon class="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
    <p v-if="images.length > 1" class="mb-2 text-xs text-secondary-600">
      {{ t('management.photoHint') }}
    </p>
    <p v-else-if="existing && !images.length" class="mb-2 text-xs text-secondary-600">
      {{ t('management.photoFallback') }}
    </p>
    <div
      v-if="images.length < maxImages"
      class="rounded-lg border border-dashed p-3 transition-colors"
      :class="
        dragging ? 'border-primary-600 bg-primary-50' : 'border-secondary-300 bg-secondary-50'
      "
      @dragover.prevent="dragging = !disabled && !checking"
      @dragleave.prevent="dragging = false"
      @drop.prevent="choose($event.dataTransfer?.files ?? null)"
    >
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" class="admin-btn" @click="input?.click()">
          <ArrowUpTrayIcon class="size-4" aria-hidden="true" />
          {{ t('management.choosePhotos') }}
        </button>
        <input
          ref="input"
          type="file"
          hidden
          multiple
          :accept="formats.join(',')"
          :aria-label="t('management.choosePhotos')"
          @change="choose(input?.files ?? null)"
        />
        <span class="text-sm text-secondary-600">{{ t('management.drag') }}</span>
      </div>
      <p class="mt-2 text-xs text-secondary-600">
        {{ t('management.photoLimits', { size: maxMB, number: maxImages }) }}
      </p>
    </div>
    <p v-if="uploading" role="status" class="mt-2 text-sm">{{ t('management.uploading') }}</p>
    <ul v-if="errors.length" class="admin-alert mt-2" role="alert">
      <li v-for="(message, i) in errors" :key="i">{{ message }}</li>
    </ul>
  </fieldset>
</template>
