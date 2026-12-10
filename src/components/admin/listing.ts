import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  useTemplateRef,
  watch,
  type Ref,
  type WatchSource,
} from 'vue';

export const pageSizes = [10, 25, 50, 100];

export function useResultsFocus() {
  const results = useTemplateRef<HTMLElement>('results');
  async function focusResults() {
    await nextTick();
    const target = results.value;
    if (!target?.isConnected) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'start' });
  }
  return { focusResults };
}

// For endpoints returning a full list. Filter changes always start at the first result.
// A removed or edited last row can also make a page cease to exist.
export function useLocalPages<T>(rows: Ref<T[]>, filters: WatchSource[]) {
  const page = ref(1);
  const pageSize = ref(25);
  const { focusResults } = useResultsFocus();
  const total = computed(() => rows.value.length);
  const last = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));
  const visible = computed(() =>
    rows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value)
  );
  watch(filters, () => {
    page.value = 1;
  });
  watch(last, (end) => {
    page.value = Math.min(page.value, end);
  });
  function goToPage(number: number) {
    page.value = Math.min(last.value, Math.max(1, number));
    void focusResults();
  }
  function changeSize(size: number) {
    pageSize.value = size;
    goToPage(1);
  }
  return { page, pageSize, total, visible, goToPage, changeSize };
}

// Abort immediately on input, including during the debounce interval. A slow old
// response must never update the list, the error state or the pagination controls.
export function useListRequest(load: (signal: AbortSignal) => Promise<void>) {
  const loading = ref(false);
  const failed = ref(false);
  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    clearTimeout(timer);
    controller?.abort();
  }
  async function refresh() {
    cancel();
    const current = new AbortController();
    controller = current;
    loading.value = true;
    failed.value = false;
    try {
      await load(current.signal);
    } catch {
      if (!current.signal.aborted) failed.value = true;
    } finally {
      if (!current.signal.aborted) loading.value = false;
    }
  }
  function schedule() {
    cancel();
    loading.value = true;
    failed.value = false;
    timer = setTimeout(refresh, 250);
  }
  onBeforeUnmount(cancel);
  return { loading, failed, refresh, schedule, cancel };
}
