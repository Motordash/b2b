import type { LocationQuery, RouteLocationRaw } from 'vue-router';
import { normalizeCode } from './quickOrder';
import type { Product } from '../../types/product';

export const pageSizes = [12, 24, 48, 96];
export const priceRanges = {
  '0-50': { min: 0, max: 50, label: '€ 0 – € 50' },
  '50-100': { min: 50, max: 100, label: '€ 50 – € 100' },
  '100-500': { min: 100, max: 500, label: '€ 100 – € 500' },
  '500+': { min: 500, max: undefined, label: '€ 500+' },
};
export const sorts = ['nameAZ', 'nameZA', 'priceLowHigh', 'priceHighLow'] as const;

export interface CatalogState {
  category: string;
  search: string;
  price: keyof typeof priceRanges | '';
  inStock: boolean;
  page: number;
  size: number;
  view: 'grid' | 'list';
  sort: (typeof sorts)[number] | '';
}

export function rememberDisplay({ view, size }: Partial<CatalogState>) {
  try {
    if (view) localStorage.setItem('4tparts.catalog.view', view);
    if (size) localStorage.setItem('4tparts.catalog.size', String(size));
  } catch {
    // The URL still carries the preference when browser storage is blocked.
  }
}

function preference(key: 'view' | 'size') {
  try {
    return localStorage.getItem('4tparts.catalog.' + key);
  } catch {
    return null;
  }
}

export function readCatalog(query: LocationQuery, category: unknown): CatalogState {
  const sizeParam = query.size ?? preference('size');
  const size = pageSizes.find((value) => String(value) === sizeParam) ?? 12;
  const mode = query.view ?? preference('view');
  const requested =
    typeof query.page === 'string' && /^\d+$/.test(query.page) ? Number(query.page) : 1;
  // The ERP catalogue accepts offsets from zero to 10,000,000.
  const page =
    Number.isSafeInteger(requested) && requested > 0 && (requested - 1) * size <= 10_000_000
      ? requested
      : 1;
  return {
    category: typeof category === 'string' ? category : '',
    search: typeof query.search === 'string' ? query.search.trim().slice(0, 140) : '',
    price:
      typeof query.price === 'string' &&
      Object.prototype.hasOwnProperty.call(priceRanges, query.price)
        ? (query.price as CatalogState['price'])
        : '',
    inStock: query.in_stock === 'true',
    page,
    size,
    view: mode === 'grid' ? 'grid' : 'list',
    sort: sorts.find((value) => value === query.sort) ?? '',
  };
}

export function catalogLocation(state: CatalogState): RouteLocationRaw {
  const query = {
    search: state.search || undefined,
    price: state.price || undefined,
    in_stock: state.inStock ? 'true' : undefined,
    page: state.page > 1 ? String(state.page) : undefined,
    size: state.size !== 12 ? String(state.size) : undefined,
    view: state.view,
    sort: state.sort || undefined,
  };
  return state.category
    ? { name: 'CategoryProducts', params: { categoryId: state.category }, query }
    : { name: 'Products', query };
}

export function catalogParams(state: CatalogState) {
  const params = new URLSearchParams({
    limit: String(state.size),
    offset: String((state.page - 1) * state.size),
  });
  if (state.category) params.set('category_id', state.category);
  if (state.inStock) params.set('in_stock', 'true');
  if (state.search) params.set('search', normalizeCode(state.search));
  if (state.price) {
    const range = priceRanges[state.price];
    params.set('min_price', String(range.min));
    if (range.max !== undefined) params.set('max_price', String(range.max));
  }
  return params.toString();
}

// Neither catalogue endpoint supports sorting. Keep each page intact and label the scope in the UI.
export function sortedPage<T extends Pick<Product, 'name' | 'price'>>(
  products: T[],
  sort: CatalogState['sort'],
  locale: string
) {
  if (!sort) return products;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return [...products].sort((a, b) => {
    if (sort === 'nameAZ') return collator.compare(a.name, b.name);
    if (sort === 'nameZA') return collator.compare(b.name, a.name);
    return sort === 'priceLowHigh' ? a.price - b.price : b.price - a.price;
  });
}
