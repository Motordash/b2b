import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import type { CartItem, ProductWithRelations } from '@/types';
import { useCartStore } from '@/stores/cart';
import { issue, maxLines, type Entry } from './quickOrder';

// Kept alive with Products, scoped to the signed-in user by App.vue.
// Drafts never reserve stock. The ERP quote and checkout remain authoritative.
export function useQuickOrder() {
  const cart = useCartStore();
  const draft = ref(new Map<string, Entry>());
  const reviewing = ref(false);
  const problemIds = shallowRef<Set<string>>();
  const undo = shallowRef<{ cart: CartItem[]; entries: Entry[] }>();
  const entries = computed(() => [...draft.value.values()]);
  const mistakes = computed(() =>
    entries.value.filter((row) => issue(row.input, cart.orderBounds(row.product)))
  );
  // Snapshot IDs so the current field stays put while a dealer corrects a number.
  const review = computed(() =>
    entries.value
      .filter((row) => !problemIds.value || problemIds.value.has(row.product.id))
      .map((row) => row.product)
  );
  const tooMany = computed(
    () => new Set([...cart.items.map((i) => i.product_id), ...draft.value.keys()]).size > maxLines
  );
  const pieces = computed(() => entries.value.reduce((sum, row) => sum + Number(row.input), 0));
  const amount = computed(
    () =>
      entries.value.reduce(
        (sum, row) => sum + Math.round(row.product.price * 100) * Number(row.input),
        0
      ) / 100
  );

  function edit(product: ProductWithRelations, input: string) {
    undo.value = undefined;
    if (!input || /^0+$/.test(input)) draft.value.delete(product.id);
    else draft.value.set(product.id, { product, input });
  }

  function clear() {
    draft.value.clear();
    if (reviewing.value) showReview(false);
  }

  function merge(rows: Entry[]) {
    for (const { product, input } of rows) {
      const current = draft.value.get(product.id);
      const previous = current?.input ?? '0';
      edit(product, String(Number(previous) + Number(input)));
    }
    showReview(true);
  }

  let lastPosition = 0;
  function showReview(show: boolean, errors = false) {
    if (show && !reviewing.value) lastPosition = window.scrollY;
    reviewing.value = show;
    problemIds.value = errors ? new Set(mistakes.value.map((row) => row.product.id)) : undefined;
    void nextTick(() => window.scrollTo({ top: show ? 0 : lastPosition, behavior: 'instant' }));
  }

  watch(entries, (rows) => {
    if (!rows.length && reviewing.value) showReview(false);
    if (!review.value.length) problemIds.value = undefined;
  });
  // Only restore the previous cart while no subsequent change has been made.
  watch(
    () => cart.items,
    () => {
      undo.value = undefined;
    },
    { deep: true, flush: 'sync' }
  );

  function add() {
    const before = cart.items;
    const rows = entries.value;
    if (!cart.addSelection(rows)) return;
    clear();
    undo.value = { cart: before, entries: rows };
  }

  function restore() {
    const last = undo.value;
    if (!last) return;
    cart.items = last.cart;
    merge(last.entries);
  }

  return {
    draft,
    reviewing,
    problemIds,
    undo,
    entries,
    mistakes,
    review,
    tooMany,
    pieces,
    amount,
    edit,
    merge,
    showReview,
    add,
    restore,
  };
}
