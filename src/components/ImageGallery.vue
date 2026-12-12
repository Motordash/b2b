<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MagnifyingGlassPlusIcon,
  PhotoIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline';

const props = withDefaults(
  defineProps<{
    images: string[];
    alt?: string;
    showThumbnails?: boolean;
    compact?: boolean;
    allowZoom?: boolean;
    initialIndex?: number;
  }>(),
  { alt: '', showThumbnails: true, allowZoom: true, initialIndex: 0 }
);

const failed = ref(new Set<string>());
const images = computed(() => [
  ...new Set(props.images.filter((url) => url && !failed.value.has(url))),
]);
const index = ref(0);
const selected = computed(() => images.value[index.value]);
const dialog = ref<HTMLDialogElement>();

watch(
  [() => JSON.stringify(props.images), () => props.initialIndex],
  () => {
    failed.value.clear();
    index.value = Math.max(0, Math.min(props.initialIndex, images.value.length - 1));
  },
  { immediate: true }
);

function move(distance: number) {
  if (images.value.length)
    index.value = (index.value + distance + images.value.length) % images.value.length;
}

function onFailure(url: string) {
  const current = selected.value;
  failed.value.add(url);
  const kept = current ? images.value.indexOf(current) : -1;
  index.value = kept >= 0 ? kept : Math.max(0, Math.min(index.value, images.value.length - 1));
  if (!images.value.length) dialog.value?.close();
}
</script>

<template>
  <div :class="compact ? 'size-12 shrink-0' : 'min-w-0'">
    <div
      class="relative grid place-items-center border border-secondary-200 bg-white"
      :class="compact ? 'size-full rounded-lg' : 'h-[clamp(14rem,58vw,27rem)] rounded-xl p-4'"
    >
      <PhotoIcon
        v-if="!selected"
        class="text-secondary-300"
        :class="compact ? 'size-6' : 'size-16'"
        :aria-label="$t('imageGallery.productImage')"
      />
      <button
        v-else
        type="button"
        class="absolute rounded-lg"
        :class="[compact ? 'inset-0.5' : 'inset-3', { 'cursor-zoom-in': allowZoom }]"
        :aria-label="allowZoom ? $t('catalog.zoom') + (compact ? ' · ' + alt : '') : alt"
        :disabled="!allowZoom"
        @click="dialog?.showModal()"
      >
        <img
          :key="selected"
          :loading="compact ? 'lazy' : 'eager'"
          :src="selected"
          :alt="alt || $t('imageGallery.productImage')"
          class="size-full object-contain"
          @error="onFailure(($event.target as HTMLImageElement).getAttribute('src') || '')"
        />
        <span
          v-if="allowZoom && !compact"
          class="absolute right-0 top-0 grid size-10 place-items-center rounded-lg border border-secondary-200 bg-white/95 text-primary-700"
        >
          <MagnifyingGlassPlusIcon class="size-5" aria-hidden="true" />
        </span>
      </button>
      <template v-if="images.length > 1 && !compact">
        <button
          type="button"
          class="image-button left-2"
          :aria-label="$t('catalog.previousImage')"
          @click="move(-1)"
        >
          <ChevronLeftIcon aria-hidden="true" class="size-5" />
        </button>
        <button
          type="button"
          class="image-button right-2"
          :aria-label="$t('catalog.nextImage')"
          @click="move(1)"
        >
          <ChevronRightIcon aria-hidden="true" class="size-5" />
        </button>
      </template>
    </div>

    <div v-if="images.length > 1 && showThumbnails && !compact" class="mt-3 flex flex-wrap gap-2">
      <button
        v-for="(image, i) in images"
        :key="image"
        type="button"
        class="size-16 rounded-lg border bg-white p-1"
        :class="
          index === i
            ? 'border-primary-600 ring-1 ring-primary-600'
            : 'border-secondary-200 hover:border-primary-400'
        "
        :aria-pressed="index === i"
        @click="index = i"
      >
        <img
          :src="image"
          :alt="$t('imageGallery.thumbnail', { index: i + 1 })"
          class="size-full object-contain"
          loading="lazy"
          @error="onFailure(image)"
        />
      </button>
    </div>

    <dialog
      ref="dialog"
      class="product-zoom fixed inset-0 m-auto w-[min(94vw,72rem)] max-w-none rounded-xl border-0 bg-white p-0 backdrop:bg-secondary-900/80"
      :aria-label="alt || $t('imageGallery.productImage')"
      @click.self="dialog?.close()"
      @keydown.left.prevent="move(-1)"
      @keydown.right.prevent="move(1)"
    >
      <div class="relative flex h-[85dvh] items-center justify-center p-4">
        <img v-if="selected" :src="selected" :alt="alt" class="size-full object-contain" />
        <button
          type="button"
          class="image-button right-3 top-3"
          :aria-label="$t('portal.close')"
          autofocus
          @click="dialog?.close()"
        >
          <XMarkIcon aria-hidden="true" class="size-6" />
        </button>
        <template v-if="images.length > 1">
          <button
            type="button"
            class="image-button left-3"
            :aria-label="$t('catalog.previousImage')"
            @click="move(-1)"
          >
            <ChevronLeftIcon aria-hidden="true" class="size-5" />
          </button>
          <button
            type="button"
            class="image-button right-3"
            :aria-label="$t('catalog.nextImage')"
            @click="move(1)"
          >
            <ChevronRightIcon aria-hidden="true" class="size-5" />
          </button>
          <span
            class="absolute bottom-3 rounded-full bg-secondary-900/80 px-3 py-1 text-sm tabular-nums text-white"
            aria-live="polite"
            >{{ index + 1 }} / {{ images.length }}</span
          >
        </template>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
@reference '../style.css';
.image-button {
  @apply absolute grid size-11 place-items-center rounded-lg border border-secondary-200 bg-white/95 text-primary-700 shadow-sm hover:bg-primary-50;
}
:global(html:has(dialog.product-zoom[open])) {
  overflow: hidden;
}
</style>
