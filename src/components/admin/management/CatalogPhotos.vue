<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { XMarkIcon, StarIcon } from '@heroicons/vue/24/outline';
import AdminThumbnail from '../AdminThumbnail.vue';

defineProps<{ existing: boolean; disabled: boolean }>();
const images = defineModel<string[]>({ required: true });
const { t } = useI18n();
const url = ref('');
const input = ref<HTMLInputElement>();
function addPending() {
  const value = url.value.trim();
  if (!value) return true;
  if (!input.value?.reportValidity()) return false;
  if (!images.value.includes(value)) images.value = [...images.value, value];
  url.value = '';
  return true;
}
defineExpose({ addPending });
</script>
<template>
  <fieldset class="min-w-0" :disabled="disabled">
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
          @click="images = images.filter((item) => item !== photo)"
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
    <details v-if="images.length < 20">
      <summary class="cursor-pointer text-sm font-medium text-primary-700 hover:underline">
        {{ t('management.addImage') }}
      </summary>
      <div class="mt-2 flex items-end gap-2">
        <label class="admin-label flex-1"
          >{{ t('management.imageUrl') }}
          <input
            ref="input"
            v-model="url"
            type="text"
            inputmode="url"
            name="image_url"
            class="admin-input"
            placeholder="https://"
            pattern="https://.+|/files/.+"
            maxlength="1500"
            @keydown.enter.prevent="addPending"
          />
        </label>
        <button type="button" class="admin-btn" :disabled="!url.trim()" @click="addPending">
          {{ t('management.addImage') }}
        </button>
      </div>
    </details>
  </fieldset>
</template>
