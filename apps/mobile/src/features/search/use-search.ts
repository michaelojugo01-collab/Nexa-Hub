import type { SearchKind } from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';

import { toApiQuery, type SearchFilters } from './search-params';

export const SEARCH_PAGE_SIZE = 20;

/** Whether the server would accept this search (2+ letters, or browsing a category or type). */
export function canSearch(filters: SearchFilters, kind: SearchKind = 'products') {
  const letters = filters.q.replace(/[^\p{L}\p{N}]/gu, '').length;
  // R7: campus filters list products without a query (stores don't take them).
  const campus =
    kind === 'products' &&
    (!!filters.campus || !!filters.verifiedStudents || !!filters.campusDelivery);
  return letters >= 2 || (!filters.q.trim() && (!!filters.category || !!filters.type || campus));
}

/**
 * GET /v1/search, products. TanStack Query gives each query its own key and AbortSignal: when
 * the query changes, the old request is cancelled and its answer can never replace the new
 * one. `placeholderData` keeps the previous results on screen while the new ones load.
 */
export function useProductSearch(filters: SearchFilters, enabled = true) {
  const query = toApiQuery(filters, 'products');
  return useInfiniteQuery({
    queryKey: queryKeys.search('products', query),
    queryFn: ({ pageParam, signal }) =>
      api.searchProducts({ ...query, cursor: pageParam, limit: SEARCH_PAGE_SIZE }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    enabled: enabled && canSearch(filters),
  });
}

/** GET /v1/search, stores. */
export function useStoreSearch(filters: SearchFilters, enabled = true, limit = SEARCH_PAGE_SIZE) {
  const query = toApiQuery(filters, 'stores');
  return useInfiniteQuery({
    queryKey: [...queryKeys.search('stores', query), limit],
    queryFn: ({ pageParam, signal }) =>
      api.searchStores({ ...query, cursor: pageParam, limit }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    enabled: enabled && canSearch(filters, 'stores'),
  });
}

/** GET /v1/search/suggestions (proposed). Old requests are cancelled the same way. */
export function useSearchSuggestions(q: string, enabled: boolean) {
  const text = q.trim();
  return useQuery({
    queryKey: queryKeys.searchSuggestions(text),
    queryFn: ({ signal }) => api.listSearchSuggestions(text, { signal }),
    enabled: enabled && text.length >= 1,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    select: (page) => page.data,
  });
}

export type { SearchKind };
