import type { ProductWithRelations } from '@/types/product';

type Product = ProductWithRelations & { item_code?: string };
type Request = (url: string, init: RequestInit) => Promise<Response>;
export type Entry = { product: Product; input: string };
export type SourceLine = { code: string; quantity: number };
export const maxLines = 100;
const productsUrl =
  (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:5174').replace(/\/$/, '') +
  '/api/products?';

export function normalizeCode(term: string) {
  const match = /^tp[- ]?(\d{1,5})$/i.exec(term.trim());
  return match ? 'TP-' + match[1]!.padStart(5, '0') : term.trim();
}

export function validQuantity(input: string) {
  return /^\d+$/.test(input) && Number.isSafeInteger(Number(input)) && Number(input) > 0;
}

export function parseRows(text: string) {
  const rows: SourceLine[] = [];
  const invalid: number[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    if (!raw.trim()) return;
    // Keep tab/semicolon boundaries. Never turn a decimal or a missing quantity into an order.
    const parts = raw.split(/[\t;,]/).map((s) => s.trim());
    const [code, amount] = parts;
    if (parts.length !== 2 || !code || !amount || !validQuantity(amount)) {
      invalid.push(index + 1);
    } else rows.push({ code, quantity: Number(amount) });
  });
  return { rows, invalid };
}

function validPage(page: { products: Product[]; total: number }, offset: number) {
  return (
    Number.isSafeInteger(page.total) &&
    page.total >= 0 &&
    Array.isArray(page.products) &&
    (page.products.length > 0 || offset === page.total)
  );
}

// Only the authenticated, published B2B catalogue is eligible. The ERP text search
// doesn't index imported barcodes or supplier numbers. Read pages only for these tools.
export async function publishedProducts(
  request: Request,
  signal: AbortSignal,
  filters = new URLSearchParams()
) {
  const products: Product[] = [];
  const params = new URLSearchParams(filters);
  params.delete('search');
  params.set('limit', '100');
  let total: number | undefined;
  do {
    params.set('offset', String(products.length));
    const response = await request(productsUrl + params, { signal });
    if (!response.ok) throw new Error('Catalogue unavailable');
    const page = await response.json();
    if (signal.aborted || !validPage(page, products.length))
      throw new Error('Incomplete catalogue');
    if (total !== undefined && total !== page.total) throw new Error('Catalogue changed');
    total = page.total as number;
    products.push(...page.products);
  } while (products.length < total);
  if (products.length !== total || new Set(products.map((p) => p.id)).size !== total)
    throw new Error('Catalogue changed');
  return products;
}

// Most imported titles are English. Only try a second term when the dealer's
// original query has no matches. Never substitute a part number on import.
const workshopTerms = new Map([
  ['schakelpook', 'gear lever'],
  ['schakelpoken', 'gear lever'],
  ['tandwiel', 'sprocket'],
  ['achtertandwiel', 'rear sprocket'],
  ['voortandwiel', 'front sprocket'],
  ['luchtfilter', 'air filter'],
  ['remblok', 'brake pad'],
  ['remblokken', 'brake pad'],
  ['ketting', 'chain'],
  ['spatbord', 'fender'],
  ['stuur', 'handlebar'],
  ['uitlaat', 'exhaust'],
  ['carburateur', 'carburetor'],
  ['bougie', 'spark plug'],
  ['binnenband', 'inner tube'],
]);

export async function catalogPage(request: Request, params: URLSearchParams, signal: AbortSignal) {
  const term = params.get('search') || '';
  if (/^\d{13}$/.test(term)) {
    const all = await publishedProducts(request, signal, params);
    const matches = all.filter((product) => product.barcode === term);
    const start = Number(params.get('offset'));
    return {
      products: matches.slice(start, start + Number(params.get('limit'))),
      total: matches.length,
    };
  }

  async function load(query: URLSearchParams): Promise<{ products: Product[]; total: number }> {
    const response = await request(productsUrl + query, { signal });
    if (!response.ok) throw new Error('Catalogue unavailable');
    return response.json();
  }
  const first = await load(params);
  const alternative = workshopTerms.get(term.toLowerCase());
  if (!alternative || first.total !== 0 || signal.aborted) return first;
  const translated = new URLSearchParams(params);
  translated.set('search', alternative);
  return load(translated);
}

function codeIndex(products: Product[], fromOrder: boolean) {
  const index = new Map<string, Product | null>();
  const key = (value: string) => (fromOrder ? value : normalizeCode(value).toUpperCase());
  // Historical product IDs are case sensitive. An ambiguous reference must
  // never select whichever product happened to be listed first.
  for (const product of products) {
    const aliases = fromOrder
      ? [product.id, product.item_code]
      : [product.b2b_sku, product.part_number, product.barcode, product.item_code];
    for (const value of aliases) {
      if (!value) continue;
      const code = key(value);
      const previous = index.get(code);
      index.set(code, previous === undefined || previous === product ? product : null);
    }
  }
  return (value: string) => index.get(key(value));
}

export function resolveRows(rows: SourceLine[], products: Product[], fromOrder: boolean) {
  const find = codeIndex(products, fromOrder);
  const matched = new Map<string, Entry>();
  const unknown = new Set<string>();
  for (const { code, quantity } of rows) {
    const product = code && find(code);
    if (!product || !Number.isSafeInteger(quantity) || quantity <= 0) {
      unknown.add(code || '—');
      continue;
    }
    const count = quantity + Number(matched.get(product.id)?.input ?? 0);
    if (!Number.isSafeInteger(count)) unknown.add(code);
    else matched.set(product.id, { product, input: String(count) });
  }
  return { entries: [...matched.values()], unknown: [...unknown] };
}

export function bounds(product: Product, inCart: number, remaining: number) {
  const min = Math.max(1, (product.min_order_quantity || 1) - inCart);
  const max =
    product.in_stock &&
    !product.coming_soon &&
    Number.isFinite(remaining) &&
    Number.isFinite(product.price) &&
    product.price > 0
      ? Math.floor(remaining)
      : 0;
  return { min, max };
}
export function issue(input: string, { min, max }: ReturnType<typeof bounds>) {
  if (!input) return;
  if (!validQuantity(input)) return 'invalid';
  if (!max || min > max) return 'unavailable';
  if (Number(input) < min) return 'minimum';
  if (Number(input) > max) return 'maximum';
}
