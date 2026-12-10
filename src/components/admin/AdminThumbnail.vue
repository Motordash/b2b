<script setup lang="ts">
import { ref, watch } from 'vue';
import { PhotoIcon } from '@heroicons/vue/24/outline';
const props = defineProps<{ src?: string | null }>();
const failed = ref(false);
watch(
  () => props.src,
  () => {
    failed.value = false;
  }
);
</script>

<template>
  <div
    class="grid size-12 shrink-0 place-items-center rounded-lg border border-secondary-100 bg-white p-1"
    aria-hidden="true"
  >
    <img
      v-if="src && !failed"
      :src="src"
      loading="lazy"
      alt=""
      class="size-10 object-contain"
      @error="failed = true"
    />
    <PhotoIcon v-else class="size-5 text-secondary-400" />
  </div>
</template>
