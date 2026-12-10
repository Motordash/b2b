import { computed, ref, watch } from 'vue';
import type { ProductWithRelations } from '../../types/product';
import { useAuthStore } from '../../stores/auth';
import { useListRequest, useResultsFocus } from './listing';

type ProductsPage = {
  products: ProductWithRelations[];
  total: number;
  stock_source: string;
};
type StockFilter = '' | 'in' | 'out' | 'low' | 'high';

export function stockOf(product: ProductWithRelations) {
  return product.stock ?? product.inventory?.stock ?? 0;
}

// Legacy product and stock screens share /api/products, but must not overwrite
// the customer's product page or one another when a tab is kept alive.
export function useAdminProducts() {
  const auth = useAuthStore();
  const endpoint =
    (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(/\/$/, '') +
    '/api/products';
  const { focusResults } = useResultsFocus();
  const search = ref('');
  const category = ref('');
  const stock = ref<StockFilter>('');
  const link = ref('');
  const page = ref(1);
  const pageSize = ref(25);
  const count = ref(0);
  const rows = ref<ProductWithRelations[]>([]);
  const erpManagedStock = ref(false);
  // The API supports positive stock, but not low/zero stock or Shopify link filters.
  // Only these filters need all matching pages. Fetch in batches, once per search.
  const local = computed(() => !!link.value || ['high', 'low', 'out'].includes(stock.value));
  const filtered = computed(() =>
    rows.value.filter((item) => {
      const quantity = stockOf(item);
      if (stock.value === 'low' && !(quantity > 0 && quantity <= 10)) return false;
      if (stock.value === 'high' && quantity <= 10) return false;
      if (stock.value === 'out' && quantity !== 0) return false;
      return !link.value || !!item.inventory?.shopify_variant_id === (link.value === 'linked');
    })
  );
  const total = computed(() => (local.value ? filtered.value.length : count.value));
  const visible = computed(() =>
    local.value
      ? filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value)
      : rows.value
  );
  const { loading, failed, refresh, schedule } = useListRequest(async (signal) => {
    const params = new URLSearchParams();
    if (search.value.trim()) params.set('search', search.value.trim());
    if (category.value) params.set('category_id', category.value);
    if (stock.value === 'in') params.set('in_stock', 'true');
    const batch = local.value;
    const limit = batch ? 100 : pageSize.value;
    let offset = batch ? 0 : (page.value - 1) * limit;
    params.set('limit', String(limit));
    const products: ProductWithRelations[] = [];
    let data: ProductsPage;
    do {
      params.set('offset', String(offset));
      const response = await auth.authenticatedFetch(endpoint + '?' + params, { signal });
      if (!response.ok) throw new Error();
      data = await response.json();
      if (signal.aborted) return;
      if (!Array.isArray(data.products) || !Number.isSafeInteger(data.total)) throw new Error();
      products.push(...data.products);
      offset += data.products.length;
    } while (batch && data.products.length && offset < data.total);
    rows.value = products;
    erpManagedStock.value = data.stock_source === 'erpnext';
    count.value = data.total;
    const last = Math.max(1, Math.ceil(total.value / pageSize.value));
    if (page.value > last) {
      page.value = last;
      if (!batch) await refresh();
    }
  });

  watch([search, category, stock, link], ([term], [oldTerm]) => {
    page.value = 1;
    if (term !== oldTerm && term) schedule();
    else void refresh();
  });
  async function goToPage(number: number) {
    page.value = number;
    if (!local.value) await refresh();
    if (!loading.value) await focusResults();
  }
  function changeSize(size: number) {
    pageSize.value = size;
    void goToPage(1);
  }
  function clear() {
    search.value = category.value = stock.value = link.value = '';
  }
  return {
    search,
    category,
    stock,
    link,
    loading,
    failed,
    refresh,
    clear,
    erpManagedStock,
    visible,
    total,
    pageSize,
    page,
    goToPage,
    changeSize,
  };
}
