<template>
  <div class="flex min-h-[calc(100svh-5rem)] flex-col bg-secondary-50">
    <header class="border-b border-secondary-200 bg-white">
      <div
        class="mx-auto flex min-h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10"
      >
        <BrandMark />
        <LanguageSwitcher compact />
      </div>
    </header>
    <div class="flex flex-1 items-center justify-center px-4 py-7 sm:py-12">
      <div class="w-full" :class="wide ? 'max-w-2xl' : 'max-w-[450px]'">
        <div class="rounded-xl border border-secondary-200 bg-white shadow-sm">
          <div class="p-5 sm:p-8">
            <slot />
          </div>
          <div
            v-if="$slots.actions"
            class="rounded-b-xl border-t border-secondary-200 bg-secondary-50/70 px-5 py-4 text-center text-sm text-secondary-600"
          >
            <slot name="actions" />
          </div>
        </div>
        <slot name="footnote" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import BrandMark from '../BrandMark.vue';
import LanguageSwitcher from '../LanguageSwitcher.vue';

defineProps<{ wide?: boolean }>();
</script>
