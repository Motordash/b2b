<template>
  <section class="space-y-4" :aria-label="t('management.stock')">
    <p
      v-if="notice && !items.some((row) => row.item === actionItem)"
      role="status"
      class="admin-note"
    >
      {{ notice }}
    </p>
    <div class="admin-panel">
      <AdminToolbar
        v-model="search"
        :maxlength="100"
        :disabled="locked"
        :placeholder="t('management.stockSearch')"
        :active="Boolean(filter)"
      >
        <label class="admin-label">
          {{ t('management.allocation') }}
          <select v-model="filter" class="admin-input" :disabled="locked">
            <option value="">{{ t('management.allAllocations') }}</option>
            <option v-for="mode in modes" :key="mode" :value="mode">
              {{ t('management.' + mode) }}
            </option>
          </select>
        </label>
        <button
          v-if="search || filter"
          type="button"
          class="admin-quiet"
          :disabled="locked"
          @click="
            search = '';
            filter = '';
          "
        >
          {{ t('management.clear') }}
        </button>
        <template #actions
          ><button type="button" class="admin-btn" :disabled="loading || locked" @click="reload">
            <ArrowPathIcon
              aria-hidden="true"
              class="size-4"
              :class="{ 'animate-spin': loading }"
            />{{ t('management.refresh') }}
          </button></template
        >
      </AdminToolbar>
      <div ref="results" tabindex="-1" class="admin-results" :aria-busy="loading">
        <StockPager
          class="admin-page-top"
          :depth="history.length"
          :next="next"
          :busy="locked || loading"
          @first="move([])"
          @previous="move(history.slice(0, -1))"
          @next="next && move([...history, next])"
        />
        <div
          v-if="failed"
          class="admin-alert m-4 flex flex-wrap items-center justify-between gap-2"
          role="alert"
        >
          {{ t('management.stockError') }}
          <button type="button" class="admin-btn" @click="refresh">
            {{ t('categories.tryAgain') }}
          </button>
        </div>
        <p v-else-if="loading" role="status" class="admin-message">
          {{ t('common.actions.loading') }}
        </p>
        <p v-else-if="!items.length" class="admin-message" role="status">
          {{ t('management.noProducts') }}
        </p>
        <table v-else class="admin-table" :aria-label="t('management.stock')">
          <thead>
            <tr>
              <th scope="col">{{ t('management.article') }}</th>
              <th scope="col" class="text-right">{{ t('management.physical') }}</th>
              <th scope="col">{{ t('management.allocation') }}</th>
              <th scope="col" class="whitespace-nowrap">B2B / B2C</th>
              <th scope="col">
                <span class="sr-only">{{ t('management.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in items"
              :key="row.item"
              :class="{ 'bg-primary-50': draft?.item === row.item }"
            >
              <th scope="row" class="admin-wide text-left font-semibold text-secondary-900">
                {{ row.label }}
                <div
                  class="mt-1 flex flex-wrap items-center gap-2 text-xs font-normal text-secondary-500"
                >
                  <span class="font-mono">{{ row.item }}</span>
                  <span
                    v-if="!row.listed_b2b"
                    class="rounded bg-secondary-100 px-2 py-0.5 text-secondary-600"
                    >{{ t('management.unlisted') }}</span
                  >
                </div>
              </th>
              <td class="max-md:order-1 md:text-right" :data-label="t('management.physical')">
                {{ row.physical ?? '—' }}
              </td>
              <td class="admin-wide max-md:order-3" :data-label="t('management.allocation')">
                <div v-if="draft?.item === row.item" class="flex flex-wrap items-center gap-2">
                  <select
                    v-model="draft.mode"
                    :aria-label="t('management.allocationFor', { code: row.item })"
                    class="admin-input flex-1"
                    :disabled="saving"
                  >
                    <option v-for="mode in modes" :key="mode" :value="mode">
                      {{ t('management.' + mode) }}
                    </option>
                  </select>
                  <label v-if="needsValue(draft.mode)" class="flex items-center gap-1">
                    <input
                      v-model.number="draft.value"
                      class="admin-input max-w-24"
                      type="number"
                      inputmode="numeric"
                      min="0"
                      step="1"
                      :max="draft.mode === 'B2B_PERCENT' ? 100 : 1000000"
                      :aria-label="
                        t(
                          draft.mode === 'B2B_PERCENT'
                            ? 'management.percent'
                            : 'management.quantity'
                        )
                      "
                      :aria-invalid="!validDraft"
                      :disabled="saving"
                      @keydown.enter="save(row)"
                    />
                    {{ draft.mode === 'B2B_PERCENT' ? '%' : t('management.units') }}
                  </label>
                  <p v-if="!validDraft" class="w-full text-xs text-danger-700" role="alert">
                    {{ t('management.stockInvalid') }}
                  </p>
                </div>
                <template v-else>
                  <span class="font-medium text-secondary-900">{{
                    t('management.' + row.mode)
                  }}</span>
                  <span v-if="needsValue(row.mode)" class="ml-1 text-secondary-600"
                    >{{ row.value
                    }}{{ row.mode === 'B2B_PERCENT' ? '%' : ' ' + t('management.units') }}</span
                  >
                </template>
                <span v-if="row.state !== 'active'" class="mt-1 block text-xs text-warning-800">{{
                  t(row.state === 'pending' ? 'management.syncPending' : 'management.syncMissing')
                }}</span>
              </td>
              <td class="max-md:order-2 lg:whitespace-nowrap" data-label="B2B / B2C">
                <span v-if="row.mode === 'SHARED' && row.b2b !== null">{{
                  t('management.shared', { qty: row.b2b })
                }}</span>
                <span v-else class="whitespace-nowrap"
                  >{{ row.b2b ?? '—' }} / {{ row.b2c ?? '—' }}</span
                >
              </td>
              <td class="admin-wide max-md:order-4">
                <div class="admin-row-actions flex flex-wrap items-center justify-end gap-2">
                  <template v-if="draft?.item === row.item">
                    <button
                      type="button"
                      class="admin-quiet"
                      :disabled="saving"
                      @click="
                        draft = null;
                        error = '';
                      "
                    >
                      {{ t('common.actions.cancel') }}
                    </button>
                    <button
                      type="button"
                      class="admin-primary"
                      :disabled="saving || !validDraft"
                      @click="save(row)"
                    >
                      {{ t(saving ? 'management.saving' : 'common.actions.save') }}
                    </button>
                  </template>
                  <template v-else>
                    <button
                      v-if="row.state === 'pending'"
                      type="button"
                      class="admin-quiet"
                      :disabled="locked || loading"
                      @click="save(row, true)"
                    >
                      {{ t('management.republish') }}
                    </button>
                    <button
                      type="button"
                      class="admin-btn"
                      :disabled="locked || loading"
                      :aria-label="t('management.editFor', { code: row.item })"
                      @click="edit(row)"
                    >
                      {{ t('common.actions.edit') }}
                    </button>
                  </template>
                </div>
                <p
                  v-if="notice && actionItem === row.item"
                  role="status"
                  class="mt-2 text-xs text-success-700"
                >
                  {{ notice }}
                </p>
                <p v-if="error && actionItem === row.item" role="alert" class="admin-alert mt-2">
                  {{ error }}
                </p>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <StockPager
        class="admin-pagination"
        :depth="history.length"
        :next="next"
        :busy="locked || loading"
        @first="move([])"
        @previous="move(history.slice(0, -1))"
        @next="next && move([...history, next])"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import StockPager from '../StockPager.vue';
import { ArrowPathIcon } from '@heroicons/vue/24/outline';
import type { ChannelMode, ChannelPolicy, ChannelPolicyPage } from '@b2b/types';
import { useAuthStore } from '../../../stores/auth';
import AdminToolbar from '../AdminToolbar.vue';
import { useListRequest, useResultsFocus } from '../listing';

const { t } = useI18n();
const emit = defineEmits<{ unsupported: [] }>();
const auth = useAuthStore();
const endpoint = `${import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174'}/api/commerce/operator/channel-stock`;
const modes: ChannelMode[] = ['B2C_ONLY', 'SHARED', 'B2B_PERCENT', 'B2B_UNITS'];
const route = useRoute();
const selectedItem = route.query.item;
const search = ref(typeof selectedItem === 'string' ? selectedItem : '');
const filter = ref('');
const items = ref<ChannelPolicy[]>([]);
const next = ref<string | null>(null);

const history = ref<string[]>([]);

const saving = ref(false);
const notice = ref('');
const error = ref('');
const draft = ref<{ item: string; mode: ChannelMode; value: number | string } | null>(null);
function needsValue(mode: ChannelMode) {
  return mode === 'B2B_PERCENT' || mode === 'B2B_UNITS';
}

const validDraft = computed(() => {
  if (!draft.value) return false;
  const { mode, value } = draft.value;
  return (
    !needsValue(mode) ||
    (typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= (mode === 'B2B_PERCENT' ? 100 : 1000000))
  );
});

const locked = computed(() => saving.value || !!draft.value);
const actionItem = ref('');
const { focusResults } = useResultsFocus();

// The stock API has cursors and no total. Commit navigation only once the
// requested page arrives, so a failed request can be retried without skipping rows.
let target: string[] = [];
const { loading, failed, refresh, schedule } = useListRequest(async (signal) => {
  const cursors = target;
  const params = new URLSearchParams({
    q: search.value.trim(),
    mode: filter.value,
    after: cursors[cursors.length - 1] ?? '',
  });
  const response = await auth.authenticatedFetch(endpoint + '?' + params, { signal });
  if (signal.aborted) return;
  if (response.status === 404) {
    emit('unsupported');
    return;
  }
  if (!response.ok) throw new Error();
  const page: ChannelPolicyPage = await response.json();
  if (signal.aborted) return;
  if (!Array.isArray(page?.items) || (page.next != null && typeof page.next !== 'string'))
    throw new Error();
  if (!page.items.length && cursors.length) {
    target = cursors.slice(0, -1);
    await refresh();
    return;
  }
  history.value = cursors;
  items.value = page.items;
  next.value = page.next;
  draft.value = null;
});

function reload() {
  error.value = notice.value = '';
  target = history.value;
  void refresh();
}

async function move(cursors: string[]) {
  if (locked.value || loading.value) return;
  target = cursors;
  notice.value = error.value = '';
  await refresh();
  if (!loading.value) await focusResults();
}

function edit(row: ChannelPolicy) {
  error.value = '';
  notice.value = '';
  draft.value = { item: row.item, mode: row.mode, value: row.value };
}

async function save(row: ChannelPolicy, retry = false) {
  if (saving.value || (!retry && (!validDraft.value || draft.value?.item !== row.item))) return;
  const mode = retry ? row.mode : draft.value!.mode;
  const value = needsValue(mode) ? Number(retry ? row.value : draft.value!.value) : 0;
  actionItem.value = row.item;
  saving.value = true;
  notice.value = '';
  error.value = '';
  try {
    const response = await auth.authenticatedFetch(`${endpoint}/${encodeURIComponent(row.item)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, value, revision: row.revision }),
    });
    if (response.status === 409) throw new Error(t('management.stockConflict'));
    if (response.status === 422) throw new Error(t('management.stockInvalid'));
    if (!response.ok) throw new Error(t('management.stockUnconfirmed'));
    const result: { item: ChannelPolicy } = await response.json();
    draft.value = null;
    const saved = result.item;
    if (filter.value && filter.value !== saved.mode) await refresh();
    else items.value = items.value.map((item) => (item.item === saved.item ? saved : item));
    notice.value =
      t('management.stockSaved', { code: saved.item }) +
      (saved.state === 'active' ? '' : ' ' + t('management.syncPending') + '.');
  } catch (problem) {
    error.value = problem instanceof Error ? problem.message : t('management.saveError');
  } finally {
    saving.value = false;
  }
}

watch([search, filter], () => {
  history.value = target = [];
  next.value = null;
  notice.value = error.value = '';
  schedule();
});

// KeepAlive can bring back an already-mounted stock tab for a different article.
watch(
  () => route.query.item,
  (item, previous) => {
    if (route.query.tab !== 'stock' || item === previous || saving.value) return;
    draft.value = null;
    filter.value = '';
    search.value = typeof item === 'string' ? item : '';
  }
);
onMounted(refresh);
</script>
