import { ref, watch } from 'vue';
import { useAuthStore } from '../../../stores/auth';
import { useListRequest } from '../listing';

type Specification = { spec_key: string; spec_value: string };
type Fields = {
  name: string;
  description: string;
  image_url: string;
  weight: number | null;
  specifications: Specification[];
};
export type Item = Fields & {
  category_id?: string;
  images?: Array<string | { image_url: string }>;
  item_code: string;
  price: number | null;
  published: boolean;
  revision: string;
  shopify_variant_id?: string | null;
};

export const endpoint =
  (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(/\/$/, '') +
  '/api/commerce/operator/catalog';

export const pageSize = 30;

// The ERP API paginates after filtering. Keep the two searches independent.
export function useCatalogPage(published: boolean) {
  const auth = useAuthStore();
  const rows = ref<Item[]>([]);
  const total = ref(0);
  const page = ref(1);
  const query = ref('');
  const { loading, failed, refresh, schedule } = useListRequest(async (signal) => {
    // The operator API always returns a maximum of 30 rows and accepts offset only.
    const params = new URLSearchParams({
      q: query.value.trim(),
      offset: String((page.value - 1) * pageSize),
    });
    params.set('published', String(published));
    const response = await auth.authenticatedFetch(endpoint + '?' + params, { signal });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (signal.aborted) return;
    if (!Array.isArray(data?.products) || !Number.isSafeInteger(data.total) || data.total < 0)
      throw new Error();
    rows.value = data.products.filter((product: Item) => product.published === published);
    total.value = data.total;
    const last = Math.max(1, Math.ceil(total.value / pageSize));
    if (page.value > last) {
      page.value = last;
      await refresh();
    }
  });

  watch(query, () => {
    page.value = 1;
    schedule();
  });
  async function changePage(target: number) {
    page.value = target;
    await refresh();
  }
  return { rows, total, page, query, loading, failed, refresh, changePage };
}
