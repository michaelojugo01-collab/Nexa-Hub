import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { toast } from '@/stores/toast-store';

type Page = { data: unknown[]; nextCursor: string | null };

/**
 * The shared shape of a paginated list screen: items in the server's order, the next-page
 * state, and a toast (data kept) when a background refresh fails.
 */
export function usePagedList<P extends Page>(
  query: UseInfiniteQueryResult<InfiniteData<P>, Error>,
) {
  const items = useMemo(
    () => (query.data?.pages.flatMap((p) => p.data) ?? []) as P['data'][number][],
    [query.data],
  );
  const refreshFailed = query.isRefetchError && !query.isFetchNextPageError && items.length > 0;
  useEffect(() => {
    if (refreshFailed) toast.show(query.error?.message ?? 'Couldn’t refresh', 'error');
  }, [refreshFailed, query.error]);
  return {
    items,
    hasNextPage: query.hasNextPage,
    fetchingNextPage: query.isFetchingNextPage,
    nextPageError: query.isFetchNextPageError,
    fetchNextPage: () => void query.fetchNextPage(),
  };
}
