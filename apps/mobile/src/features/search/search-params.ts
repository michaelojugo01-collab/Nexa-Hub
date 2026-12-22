import type {
  ProductKind,
  SearchKind,
  SearchPriceRange,
  SearchQuery,
  SearchSort,
} from '@nexa/api-contract';

import { formatKobo, parseNairaToKobo } from '@/lib/money';

/**
 * Search state lives in the route (F10): `/search?q=&kind=&type=&category=&min=&max=&sort=`
 * (min and max in kobo). Going back returns to the same results, and a link can open a search.
 * The app only carries the buyer's choices; the server filters and ranks.
 */
export type SearchFilters = {
  q: string;
  type: string | null;
  category: string | null;
  minKobo: number | null;
  maxKobo: number | null;
  sort: SearchSort;
  /** R4 (physicalProducts): only digital or only physical; in stock; delivers to an area. */
  productKind?: ProductKind | null;
  inStock?: boolean;
  deliveryArea?: string | null;
  /** R11 (reviews): the server's cached rating at least this ("4★ & up" sends 4). */
  minRating?: number | null;
  /** "Search instead for …": the server must not correct the query. */
  exact?: boolean;
};

export type SearchRouteParams = Partial<
  Record<
    | 'q'
    | 'kind'
    | 'type'
    | 'category'
    | 'min'
    | 'max'
    | 'sort'
    | 'exact'
    | 'pkind'
    | 'instock'
    | 'area'
    | 'rating',
    string | string[]
  >
>;

export const SORT_OPTIONS: { value: SearchSort; label: string }[] = [
  { value: 'relevance', label: 'Best match' },
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  // R11: only offered while `reviews` is on (FilterSheet); the server ranks by its cached average.
  { value: 'rating_desc', label: 'Highest rated' },
];

/** R11: the one rating filter the app offers (the server accepts 1–5). */
export const MIN_RATING_CHOICE = 4;
export const MIN_RATING_LABEL = '4★ & up';

/** Stores can only be sorted by relevance or newest (server rule, see the contract). */
export const STORE_SORTS: SearchSort[] = ['relevance', 'newest'];

export const emptyFilters: SearchFilters = {
  q: '',
  type: null,
  category: null,
  minKobo: null,
  maxKobo: null,
  sort: 'relevance',
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const kobo = (v: string | undefined) => (v && /^\d{1,12}$/.test(v) ? Number(v) : null);

export function parseSearchParams(params: SearchRouteParams): {
  filters: SearchFilters;
  kind: SearchKind;
} {
  const sort = one(params.sort) as SearchSort | undefined;
  return {
    kind: one(params.kind) === 'stores' ? 'stores' : 'products',
    filters: {
      q: (one(params.q) ?? '').slice(0, 100),
      type: one(params.type) || null,
      category: one(params.category) || null,
      minKobo: kobo(one(params.min)),
      maxKobo: kobo(one(params.max)),
      sort: sort && SORT_OPTIONS.some((o) => o.value === sort) ? sort : 'relevance',
      ...(one(params.exact) === '1' ? { exact: true } : {}),
      ...(one(params.pkind) === 'physical' || one(params.pkind) === 'digital'
        ? { productKind: one(params.pkind) as ProductKind }
        : {}),
      ...(one(params.instock) === '1' ? { inStock: true } : {}),
      ...(one(params.area) ? { deliveryArea: one(params.area)!.slice(0, 40) } : {}),
      ...(/^[1-5]$/.test(one(params.rating) ?? '')
        ? { minRating: Number(one(params.rating)) }
        : {}),
    },
  };
}

/** Route parameters for a search (defaults left out, so links stay short). */
export function toRouteParams(filters: SearchFilters, kind: SearchKind = 'products') {
  const params: Record<string, string> = {};
  if (filters.q) params.q = filters.q;
  if (kind !== 'products') params.kind = kind;
  if (filters.type) params.type = filters.type;
  if (filters.category) params.category = filters.category;
  if (filters.minKobo !== null) params.min = String(filters.minKobo);
  if (filters.maxKobo !== null) params.max = String(filters.maxKobo);
  if (filters.sort !== 'relevance') params.sort = filters.sort;
  if (filters.exact) params.exact = '1';
  if (filters.productKind) params.pkind = filters.productKind;
  if (filters.inStock) params.instock = '1';
  if (filters.deliveryArea) params.area = filters.deliveryArea;
  if (filters.minRating) params.rating = String(filters.minRating);
  return params;
}

/** What the API gets. Stores ignore product-only filters and price sorts. */
export function toApiQuery(
  filters: SearchFilters,
  kind: SearchKind = 'products',
): Omit<SearchQuery, 'kind'> {
  const q = filters.q.trim() || undefined;
  const exact = filters.exact ? true : undefined;
  if (kind === 'stores') {
    return {
      q,
      exact,
      category: filters.category ?? undefined,
      sort: STORE_SORTS.includes(filters.sort) ? filters.sort : 'relevance',
    };
  }
  return {
    q,
    type: filters.type ?? undefined,
    category: filters.category ?? undefined,
    minPriceKobo: filters.minKobo ?? undefined,
    maxPriceKobo: filters.maxKobo ?? undefined,
    sort: filters.sort,
    exact,
    productKind: filters.productKind ?? undefined,
    inStock: filters.inStock ? true : undefined,
    deliveryArea: filters.deliveryArea ?? undefined,
    minRating: filters.minRating ?? undefined,
  };
}

/** A stable string for a search (scroll memory, analytics de-duplication). */
export function searchKey(filters: SearchFilters, kind: SearchKind) {
  return JSON.stringify([kind, toApiQuery(filters, kind)]);
}

export function activeFilterCount(f: SearchFilters) {
  return (
    Number(!!f.type) +
    Number(!!f.category) +
    Number(f.minKobo !== null || f.maxKobo !== null) +
    Number(f.sort !== 'relevance') +
    Number(!!f.productKind) +
    Number(!!f.inStock) +
    Number(!!f.deliveryArea) +
    Number(!!f.minRating)
  );
}

/**
 * The buyer types naira; the API takes kobo. Empty → null (no limit); anything that isn't an
 * amount → 'invalid'.
 */
export function nairaInputToKobo(input: string): number | null | 'invalid' {
  if (!input.trim()) return null;
  return parseNairaToKobo(input) ?? 'invalid';
}

export function priceLabel(
  minKobo: number | null,
  maxKobo: number | null,
  ranges: readonly SearchPriceRange[] = [],
) {
  const named = ranges.find((r) => r.minPriceKobo === minKobo && r.maxPriceKobo === maxKobo);
  if (named) return named.label;
  if (minKobo !== null && maxKobo !== null)
    return `${formatKobo(minKobo)} – ${formatKobo(maxKobo)}`;
  if (minKobo !== null) return `From ${formatKobo(minKobo)}`;
  if (maxKobo !== null) return `Up to ${formatKobo(maxKobo)}`;
  return '';
}

export type FilterChip = {
  key: 'type' | 'category' | 'price' | 'rating' | 'sort';
  label: string;
};

/** Removable chips for the active filters, labelled with the names the server gave. */
export function filterChips(
  f: SearchFilters,
  names: {
    type?: (code: string) => string | undefined;
    category?: (slug: string) => string | undefined;
    priceRanges?: readonly SearchPriceRange[];
  } = {},
): FilterChip[] {
  const chips: FilterChip[] = [];
  if (f.type) chips.push({ key: 'type', label: names.type?.(f.type) ?? f.type });
  if (f.category) {
    chips.push({ key: 'category', label: names.category?.(f.category) ?? f.category });
  }
  if (f.minKobo !== null || f.maxKobo !== null) {
    chips.push({ key: 'price', label: priceLabel(f.minKobo, f.maxKobo, names.priceRanges) });
  }
  if (f.minRating) chips.push({ key: 'rating', label: MIN_RATING_LABEL });
  if (f.sort !== 'relevance') {
    chips.push({ key: 'sort', label: SORT_OPTIONS.find((o) => o.value === f.sort)!.label });
  }
  return chips;
}

export function removeChip(f: SearchFilters, key: FilterChip['key']): SearchFilters {
  switch (key) {
    case 'type':
      return { ...f, type: null };
    case 'category':
      return { ...f, category: null };
    case 'price':
      return { ...f, minKobo: null, maxKobo: null };
    case 'rating':
      return { ...f, minRating: null };
    case 'sort':
      return { ...f, sort: 'relevance' };
  }
}
