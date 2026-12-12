import type { ProductWithRelations } from '@/types/product';

const gateway = (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(
  /\/$/,
  ''
);
const recentLimit = 4;
const orderLimit = 9;

function usableId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length > 0 &&
    id.length <= 200 &&
    id !== '.' &&
    id !== '..' &&
    !/[/?#\\]/.test(id)
  );
}

// Store only catalogue IDs, scoped to this account on this browser.
function viewedKey(account: string) {
  return 'b2b_viewed_v1:' + account;
}

export function recentlyViewed(account: string): string[] {
  if (!account) return [];
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(viewedKey(account)) || '[]');
    return Array.isArray(ids) ? [...new Set(ids.filter(usableId))].slice(0, recentLimit) : [];
  } catch {
    return [];
  }
}

export function rememberView(account: string, id: string) {
  if (!account || !usableId(id)) return;
  const ids = [id, ...recentlyViewed(account).filter((value) => value !== id)].slice(
    0,
    recentLimit
  );
  try {
    localStorage.setItem(viewedKey(account), JSON.stringify(ids));
  } catch {
    // Optional browser storage must never break the product page.
  }
}

export function clearViewed(account: string) {
  try {
    localStorage.removeItem(viewedKey(account));
  } catch {
    // The list can still be dismissed for the current page.
  }
}

export type Invoice = {
  id?: string;
  invoice_number?: string;
  status: string;
  order_status: string;
  created_at: string;
  items?: { product_id: string; product_name: string; quantity: number }[];
};

export type PreviousOrder = {
  id: string;
  name: string;
  date: string;
  quantity: number;
};

export function canReorder(invoice: Invoice) {
  return (
    ['confirmed', 'processing', 'shipped', 'delivered'].includes(invoice.order_status) &&
    !['draft', 'void', 'refunded', 'uncollectible'].includes(invoice.status)
  );
}

function validLine(line: NonNullable<Invoice['items']>[number]) {
  return usableId(line.product_id) && Number.isSafeInteger(line.quantity) && line.quantity > 0;
}

export function orderedProducts(invoices: Invoice[]): PreviousOrder[] {
  const unique = new Map<string, PreviousOrder>();
  // Both customer history endpoints return newest orders first.
  for (const invoice of invoices) {
    if (!canReorder(invoice)) continue;
    for (const line of invoice.items || []) {
      const id = line.product_id;
      if (!validLine(line) || unique.has(id)) continue;
      unique.set(id, {
        id,
        name: line.product_name || id,
        date: invoice.created_at,
        quantity: line.quantity,
      });
      if (unique.size === orderLimit) return [...unique.values()];
    }
  }
  return [...unique.values()];
}

type Request = (url: string, options: RequestInit) => Promise<Response>;
type CatalogueProduct = ProductWithRelations & { item_code?: string };

function validProduct(row: CatalogueProduct) {
  return row && usableId(row.id) && row.name && Number.isFinite(row.price) && row.price > 0;
}

// One set of requests per mount. Never reuse a previous customer's catalogue or historical prices.
export function homeRequests(request: Request, signal: AbortSignal) {
  const pending = new Map<string, Promise<CatalogueProduct | null>>();
  function get(path: string) {
    // A slow stock response should not hold up an entire section indefinitely.
    const timeout =
      typeof AbortSignal.any === 'function'
        ? AbortSignal.any([signal, AbortSignal.timeout(12000)])
        : signal;
    return request(gateway + path, { signal: timeout });
  }

  async function orders() {
    const response = await get('/api/invoices?limit=25&offset=0');
    if (!response.ok) throw new Error('History unavailable');
    const data = await response.json();
    if (!Array.isArray(data.invoices)) throw new Error('Invalid history');
    return orderedProducts(data.invoices);
  }

  async function detail(id: string) {
    const response = await get('/api/products/' + encodeURIComponent(id));
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('Product unavailable');
    const product: CatalogueProduct = await response.json();
    if (!validProduct(product) || product.id !== id) throw new Error('Invalid product');
    return product;
  }

  async function product(id: string, fromOrder = false) {
    if (!usableId(id)) return null;
    let lookup = pending.get(id);
    if (!lookup) {
      lookup = detail(id).catch((error) => {
        pending.delete(id);
        throw error;
      });
      pending.set(id, lookup);
    }
    const direct = await lookup;
    if (direct || !fromOrder || signal.aborted) return direct;

    return byItemCode(id);
  }

  async function byItemCode(id: string) {
    // ERP order lines can carry the permanent item code instead of the public portal ID.
    // Search is fuzzy. Only an exact item_code can resolve this alias.
    const params = new URLSearchParams({ search: id, limit: '12', offset: '0' });
    const response = await get('/api/products?' + params);
    if (!response.ok) throw new Error('Catalogue unavailable');
    const { products } = (await response.json()) as { products: CatalogueProduct[] };
    const exact = products.filter((item) => validProduct(item) && item.item_code === id);
    return exact.length === 1 ? (exact[0] ?? null) : null;
  }

  return { orders, product };
}
