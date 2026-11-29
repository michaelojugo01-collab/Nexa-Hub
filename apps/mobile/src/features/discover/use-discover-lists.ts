import { useInfiniteQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';

const PAGE = 20;

/** GET /v1/discover/trending, paginated (stable cursors). */
export function useTrending() {
  return useInfiniteQuery({
    queryKey: queryKeys.trending,
    queryFn: ({ pageParam, signal }) =>
      api.listTrending({ cursor: pageParam, limit: PAGE }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** New arrivals = GET /v1/products (live, public, newest first). */
export function useNewArrivals() {
  return useInfiniteQuery({
    queryKey: queryKeys.newArrivals,
    queryFn: ({ pageParam, signal }) =>
      api.listProducts({ cursor: pageParam, limit: PAGE }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Categories: the existing hook (one cached page, shared with F1, F2 and F4). */
export { useCategories } from '@/features/onboarding/use-categories';
