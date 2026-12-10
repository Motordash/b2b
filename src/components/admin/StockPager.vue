<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import {
  ChevronDoubleLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from '@heroicons/vue/24/outline';
defineProps<{ depth: number; next: string | null; busy: boolean }>();
const emit = defineEmits<{ first: []; previous: []; next: [] }>();
const { t } = useI18n();
</script>
<template>
  <nav
    v-if="depth || next"
    class="flex flex-wrap items-center justify-between gap-2"
    :aria-label="t('management.stock')"
  >
    <span class="text-sm text-secondary-600" aria-live="polite">{{
      t('management.page', { page: depth + 1 })
    }}</span>
    <div class="flex gap-1.5">
      <button
        v-if="depth > 1"
        type="button"
        class="admin-btn"
        :disabled="busy"
        :aria-label="t('management.first')"
        @click="emit('first')"
      >
        <ChevronDoubleLeftIcon class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="admin-btn"
        :disabled="!depth || busy"
        :aria-label="t('common.actions.previous')"
        @click="emit('previous')"
      >
        <ChevronLeftIcon class="size-4" aria-hidden="true" /><span class="hidden sm:inline">{{
          t('common.actions.previous')
        }}</span>
      </button>
      <button
        type="button"
        class="admin-btn"
        :disabled="!next || busy"
        :aria-label="t('common.actions.next')"
        @click="emit('next')"
      >
        <span class="hidden sm:inline">{{ t('common.actions.next') }}</span
        ><ChevronRightIcon class="size-4" aria-hidden="true" />
      </button>
    </div>
  </nav>
</template>
