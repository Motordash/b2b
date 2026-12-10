<script setup lang="ts">
import { onMounted, onBeforeUnmount, onDeactivated, ref, useId } from 'vue';
import { XMarkIcon } from '@heroicons/vue/24/outline';

defineProps<{ title: string; busy?: boolean; compact?: boolean; drawer?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
const heading = useId();
onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
onDeactivated(() => emit('close'));
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="management admin-dialog overflow-hidden bg-white p-0 text-secondary-900 shadow-xl"
      :class="[
        drawer
          ? 'my-0 mr-0 ml-auto h-dvh max-h-dvh w-full max-w-xl rounded-none'
          : 'm-auto max-h-[90dvh] w-[calc(100%-1.5rem)] rounded-xl',
        !drawer && (compact ? 'max-w-md' : 'max-w-3xl'),
      ]"
      :aria-labelledby="heading"
      @cancel.prevent="!busy && emit('close')"
      @click.self="!busy && emit('close')"
    >
      <div class="flex min-h-0 flex-col" :class="drawer ? 'h-full' : 'max-h-[90dvh]'">
        <header
          class="flex shrink-0 items-center justify-between gap-3 border-b border-secondary-200 px-4 py-3 sm:px-6"
        >
          <h2 :id="heading" class="text-lg font-semibold tracking-tight">{{ title }}</h2>
          <button
            type="button"
            :disabled="busy"
            class="admin-quiet -mr-2"
            :aria-label="$t('common.actions.close')"
            @click="emit('close')"
          >
            <XMarkIcon class="size-5" aria-hidden="true" />
          </button>
        </header>
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6"><slot /></div>
        <footer
          v-if="$slots.actions"
          class="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-secondary-200 bg-secondary-50 px-4 py-3 sm:px-6"
        >
          <slot name="actions" />
        </footer>
      </div>
    </dialog>
  </Teleport>
</template>
