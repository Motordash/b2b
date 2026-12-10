<script setup lang="ts">
import { ref, useId } from 'vue';
import { useMediaQuery } from '@vueuse/core';
import { AdjustmentsHorizontalIcon, MagnifyingGlassIcon } from '@heroicons/vue/24/outline';
const value = defineModel<string>({ required: true });
defineProps<{ placeholder: string; active: boolean; disabled?: boolean; maxlength?: number }>();
const expanded = ref(false);
const mobile = useMediaQuery('(max-width: 639px)');
const controls = useId();
</script>
<template>
  <div class="admin-toolbar">
    <div class="flex min-w-0 items-end gap-2 sm:contents">
      <label class="admin-label flex-1 sm:min-w-56">
        <span>{{ mobile ? placeholder : $t('common.actions.search') }}</span>
        <span class="relative block">
          <MagnifyingGlassIcon
            class="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-secondary-500"
            aria-hidden="true"
          />
          <input
            v-model="value"
            type="search"
            class="admin-input text-ellipsis"
            :placeholder="mobile ? $t('common.actions.search') : placeholder"
            :title="placeholder"
            :maxlength="maxlength"
            :disabled="disabled"
            style="padding-left: 2.35rem"
          />
        </span>
      </label>
      <button
        type="button"
        class="relative sm:hidden!"
        :class="active ? 'admin-primary' : 'admin-btn'"
        :aria-label="$t('common.actions.filter')"
        :aria-controls="controls"
        :aria-expanded="expanded"
        :disabled="disabled"
        @click="expanded = !expanded"
      >
        <AdjustmentsHorizontalIcon class="size-5" aria-hidden="true" />
        <span
          v-if="active"
          class="absolute top-1 right-1 size-1.5 rounded-full bg-white"
          aria-hidden="true"
        />
      </button>
    </div>
    <div :id="controls" class="min-w-0 gap-3 sm:contents" :class="expanded ? 'grid' : 'hidden'">
      <slot />
    </div>
    <slot name="actions" />
  </div>
</template>
