<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/vue/20/solid';

const props = defineProps<{
  page: number;
  pageSize: number;
  total: number;
  busy?: boolean;
  compact?: boolean;
  pageSizes?: number[];
}>();

const emit = defineEmits<{
  change: [page: number];
  'size-change': [size: number];
}>();

const { t, n } = useI18n();
const size = computed(() => Math.max(1, Math.trunc(props.pageSize) || 1));
const count = computed(() => Math.max(0, Math.trunc(props.total) || 0));
const last = computed(() => Math.max(1, Math.ceil(count.value / size.value)));
const current = computed(() => Math.max(1, Math.min(Math.trunc(props.page) || 1, last.value)));
const start = computed(() => (count.value ? (current.value - 1) * size.value + 1 : 0));
const end = computed(() => Math.min(count.value, current.value * size.value));
const sizes = computed(() =>
  [...new Set([...(props.pageSizes || []), size.value])]
    .filter((option) => Number.isSafeInteger(option) && option > 0)
    .sort((a, b) => a - b)
);

// Keep both ends reachable without rendering a button for every page.
const pages = computed(() => {
  const length = last.value;
  if (length <= 7) return Array.from({ length }, (_, i) => i + 1);
  if (current.value <= 4) return [1, 2, 3, 4, 5, null, length];
  if (current.value >= length - 3)
    return [1, null, length - 4, length - 3, length - 2, length - 1, length];
  return [1, null, current.value - 1, current.value, current.value + 1, null, length];
});

function go(page: number) {
  if (!props.busy && page !== current.value && page >= 1 && page <= last.value) {
    emit('change', page);
  }
}

function resize(event: Event) {
  const next = Number((event.target as HTMLSelectElement).value);
  if (!props.busy && next !== size.value && sizes.value.includes(next)) emit('size-change', next);
}

const jump = ref(String(current.value));
watch(current, (page) => {
  jump.value = String(page);
});
function jumpToPage() {
  const value = Number(jump.value);
  if (Number.isInteger(value)) go(Math.min(last.value, Math.max(1, value)));
  jump.value = String(current.value);
}
</script>

<template>
  <nav
    v-if="count > 0 && (!compact || last > 1)"
    :aria-label="t(compact ? 'portal.quickPagination' : 'portal.pagination')"
    :aria-busy="busy"
    class="pager flex flex-wrap items-center justify-between gap-x-5 gap-y-3 text-sm text-secondary-600"
  >
    <div
      class="flex flex-auto flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:flex-initial sm:justify-start"
    >
      <span class="whitespace-nowrap tabular-nums" aria-live="polite" aria-atomic="true">
        {{ t('portal.range', { start: n(start), end: n(end), total: n(count) }) }}
      </span>
      <label v-if="!compact && sizes.length > 1" class="flex items-center gap-2 whitespace-nowrap">
        <select
          :value="size"
          :disabled="busy"
          class="h-10 rounded-lg border border-secondary-300 bg-white px-2 font-medium text-secondary-800"
          @change="resize"
        >
          <option v-for="option in sizes" :key="option" :value="option">{{ option }}</option>
        </select>
        {{ t('portal.perPage') }}
      </label>
    </div>

    <div
      v-if="last > 1"
      class="flex items-center justify-between gap-1"
      :class="!compact && 'w-full sm:w-auto'"
    >
      <button
        type="button"
        :aria-label="t('portal.previous')"
        :disabled="busy || current === 1"
        class="pager-button border border-secondary-200 bg-white"
        @click="go(current - 1)"
      >
        <ChevronLeftIcon class="size-5" aria-hidden="true" />
      </button>
      <template v-for="(number, index) in compact ? [] : pages" :key="number ?? 'gap-' + index">
        <span v-if="number === null" aria-hidden="true" class="hidden px-1 sm:inline">…</span>
        <button
          v-else
          type="button"
          class="pager-button hidden sm:inline-flex"
          :disabled="busy"
          :aria-label="t('portal.pageNumber', { number })"
          :aria-current="number === current ? 'page' : undefined"
          :class="number === current ? 'bg-primary-700 text-white' : 'text-secondary-700'"
          @click="go(number)"
        >
          {{ number }}
        </button>
      </template>
      <form v-if="!compact" class="flex items-center gap-2 sm:hidden" @submit.prevent="jumpToPage">
        <label class="flex items-center gap-2">
          {{ t('portal.page') }}
          <input
            v-model="jump"
            type="text"
            inputmode="numeric"
            pattern="[0-9]+"
            required
            class="h-10 w-14 rounded-lg border border-secondary-300 bg-white text-center text-base tabular-nums"
            :disabled="busy"
            :aria-label="t('portal.goToPage')"
            enterkeyhint="go"
            @focus="($event.target as HTMLInputElement).select()"
            @blur="jump = String(current)"
          />
        </label>
        <span class="tabular-nums">/ {{ last }}</span>
      </form>
      <button
        type="button"
        :aria-label="t('portal.next')"
        :disabled="busy || current === last"
        class="pager-button border border-secondary-200 bg-white"
        @click="go(current + 1)"
      >
        <ChevronRightIcon class="size-5" aria-hidden="true" />
      </button>
    </div>
  </nav>
</template>

<style scoped>
.pager-button {
  min-width: 2.5rem;
  height: 2.5rem;
  padding-inline: 0.5rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.5rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.pager-button:not(.hidden) {
  display: inline-flex;
}
.pager-button:not([aria-current]):enabled:hover {
  background: var(--color-primary-100);
}
.pager-button:disabled {
  opacity: 0.46;
  cursor: default;
}
</style>
