<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { onClickOutside } from '@vueuse/core';
import { CheckIcon, GlobeAltIcon, ChevronDownIcon } from '@heroicons/vue/24/outline';

defineProps<{ compact?: boolean; alignLeft?: boolean }>();
const { locale, t } = useI18n();
const open = ref(false);
const root = ref<HTMLElement>();
const toggle = ref<HTMLButtonElement>();
const id = useId();
const languages = [
  { code: 'nl', name: 'Nederlands' },
  { code: 'en', name: 'English' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
];
const current = computed(
  () => languages.find((item) => item.code === locale.value) ?? languages[0]!
);
onClickOutside(root, () => {
  open.value = false;
});
function dismiss() {
  if (!open.value) return;
  open.value = false;
  toggle.value?.focus({ preventScroll: true });
}
function choose(code: string) {
  locale.value = code;
  localStorage.setItem('language', code);
  dismiss();
}
function focusOut(event: FocusEvent) {
  if (event.relatedTarget && !root.value?.contains(event.relatedTarget as Node)) open.value = false;
}
</script>

<template>
  <div ref="root" class="relative" @keydown.esc="dismiss" @focusout="focusOut">
    <button
      ref="toggle"
      type="button"
      :aria-label="t('navigation.selectLanguage') + ' · ' + current.name"
      :aria-controls="id"
      :aria-expanded="open"
      class="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-primary-800 hover:bg-primary-50"
      @click="open = !open"
    >
      <GlobeAltIcon class="size-5 shrink-0" aria-hidden="true" />
      <span :lang="current.code">{{ compact ? current.code.toUpperCase() : current.name }}</span>
      <ChevronDownIcon class="size-4 shrink-0 text-secondary-500" aria-hidden="true" />
    </button>
    <div
      v-if="open"
      :id="id"
      class="portal-popup w-48 p-1.5"
      :class="alignLeft ? 'left-0' : 'right-0'"
    >
      <button
        v-for="lang in languages"
        :key="lang.code"
        type="button"
        :lang="lang.code"
        :aria-pressed="locale === lang.code"
        class="portal-option justify-between"
        :class="locale === lang.code && 'bg-primary-50 font-semibold'"
        @click="choose(lang.code)"
      >
        {{ lang.name }}
        <CheckIcon v-if="locale === lang.code" class="size-4" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
