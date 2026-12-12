<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ClipboardDocumentListIcon, ArrowPathIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { useAuthStore } from '@/stores/auth';
import { canReorder, type Invoice } from './history';
import { parseRows, publishedProducts, resolveRows, type Entry } from './quickOrder';

const props = defineProps<{ invalidCodes: string[] }>();
const emit = defineEmits<{ close: []; apply: [rows: Entry[]] }>();
const { t, locale } = useI18n();
const auth = useAuthStore();
const dialog = ref<HTMLDialogElement>();
const controller = new AbortController();
const history = ref<Invoice[]>();
const fromOrder = ref(false);
const chosen = ref<Invoice>();
const text = ref('');
const busy = ref(false);
const error = ref('');
const matched = ref<Entry[]>([]);
const lines = computed(() => parseRows(text.value));
const canSubmit = computed(() => (fromOrder.value ? chosen.value : text.value.trim()));
const date = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }));
onMounted(() => dialog.value?.showModal());
onDeactivated(() => emit('close'));
onBeforeUnmount(() => {
  controller.abort();
  dialog.value?.close();
});

function reset() {
  error.value = '';
  matched.value = [];
}

async function switchMode(reorder: boolean) {
  reset();
  fromOrder.value = reorder;
  if (!reorder || history.value) return;
  busy.value = true;
  try {
    const api = (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(
      /\/$/,
      ''
    );
    const response = await auth.authenticatedFetch(api + '/api/invoices?limit=25&offset=0', {
      signal: controller.signal,
    });
    if (!response.ok) throw new Error();
    const data: { invoices: Invoice[] } = await response.json();
    history.value = data.invoices.filter((order) => canReorder(order) && order.items?.length);
  } catch {
    error.value = t('orders.error');
  } finally {
    busy.value = false;
  }
}

const source = computed(() =>
  fromOrder.value
    ? (chosen.value?.items || []).map((line) => ({
        code: line.product_id,
        quantity: line.quantity,
      }))
    : lines.value.rows
);

async function check() {
  if (busy.value || !canSubmit.value) return;
  if (props.invalidCodes.length) {
    error.value = t('quick.fixFirst', { codes: props.invalidCodes.join(', ') });
    return;
  }
  if (matched.value.length) return emit('apply', matched.value);
  reset();
  if (!fromOrder.value && lines.value.invalid.length) {
    error.value = t('quick.badRows', { rows: lines.value.invalid.join(', ') });
    return;
  }
  busy.value = true;
  try {
    const products = await publishedProducts(auth.authenticatedFetch, controller.signal);
    const { entries, unknown } = resolveRows(source.value, products, fromOrder.value);
    if (unknown.length) {
      error.value = t('quick.unknown', { codes: unknown.join(', ') });
      if (fromOrder.value) matched.value = entries;
      return;
    }
    emit('apply', entries);
  } catch {
    error.value = t('catalog.fetchError');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="m-auto w-[min(32rem,94vw)] max-w-none rounded-2xl bg-white text-secondary-900 shadow-xl backdrop:bg-primary-900/50"
      aria-labelledby="quick-dialog-title"
      @cancel.prevent="emit('close')"
      @click.self="emit('close')"
    >
      <form class="space-y-4 p-5 sm:p-6" @submit.prevent="check">
        <div class="flex items-center justify-between gap-2">
          <h2 id="quick-dialog-title" class="text-xl font-semibold tracking-tight">
            {{ t('quick.import') }}
          </h2>
          <button
            type="button"
            class="grid size-10 place-items-center rounded-lg hover:bg-secondary-100"
            :aria-label="t('portal.close')"
            @click="emit('close')"
          >
            <XMarkIcon class="size-5" />
          </button>
        </div>
        <div class="flex rounded-lg bg-secondary-100 p-1">
          <button
            v-for="mode of [false, true]"
            :key="String(mode)"
            type="button"
            :disabled="busy"
            class="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md p-1 text-sm font-medium"
            :aria-pressed="fromOrder === mode"
            :class="fromOrder === mode ? 'bg-white shadow-sm' : 'text-secondary-600'"
            @click="switchMode(mode)"
          >
            <component
              :is="mode ? ArrowPathIcon : ClipboardDocumentListIcon"
              class="hidden size-4 sm:block"
              aria-hidden="true"
            />
            {{ t(mode ? 'quick.repeat' : 'quick.paste') }}
          </button>
        </div>
        <template v-if="fromOrder">
          <p class="text-sm text-secondary-600">{{ t('quick.current') }}</p>
          <p v-if="history && !history.length" role="status" class="text-sm">
            {{ t('quick.none') }}
          </p>
          <div class="max-h-64 divide-y divide-secondary-200 overflow-auto">
            <label
              v-for="order in history"
              :key="order.id"
              class="flex min-h-14 cursor-pointer items-center gap-3 p-2 text-sm hover:bg-primary-50"
            >
              <input
                v-model="chosen"
                type="radio"
                name="order"
                :value="order"
                :disabled="busy"
                class="size-4 accent-primary-700"
                @change="reset"
              />
              <span class="grid min-w-0 flex-1 gap-1">
                <strong class="font-medium"
                  >{{ order.invoice_number || order.id }} ·
                  {{ date.format(new Date(order.created_at)) }}</strong
                >
                <span class="truncate text-xs text-secondary-600">{{
                  order.items?.map((item) => item.product_name).join(', ')
                }}</span>
              </span>
            </label>
          </div>
        </template>
        <label v-else class="grid gap-2 text-sm text-secondary-600">
          {{ t('quick.instructions') }}
          <textarea
            v-model="text"
            :disabled="busy"
            rows="6"
            maxlength="16000"
            spellcheck="false"
            autocapitalize="off"
            class="w-full rounded-lg border border-secondary-300 p-3 font-mono text-base text-secondary-900"
            :placeholder="'TP-00075\t4\nTP-00076\t2'"
            @input="reset"
          ></textarea>
        </label>
        <p
          v-if="error"
          role="alert"
          class="rounded-lg bg-danger-50 p-3 text-sm text-danger-700 [overflow-wrap:anywhere]"
        >
          {{ error }}
        </p>
        <p class="text-xs leading-relaxed text-secondary-600">{{ t('quick.merge') }}</p>
        <button
          type="submit"
          class="min-h-11 w-full rounded-lg bg-primary-700 p-3 text-sm font-semibold text-white enabled:hover:bg-primary-800 disabled:opacity-50"
          :disabled="busy || !canSubmit"
        >
          {{
            busy
              ? t('products.header.loading')
              : matched.length
                ? t('quick.partial', { count: matched.length })
                : t('quick.prepare')
          }}
        </button>
      </form>
    </dialog>
  </Teleport>
</template>
