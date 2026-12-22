import type { FeedPage } from '@nexa/api-contract';
import { isApiError } from '@nexa/api-contract';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';
import { readFeedCache, writeFeedCache } from '@/lib/feed-cache';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

/**
 * GET /v1/feed (R10, proposed). Pages in the server's order; the app never scores, re-ranks or
 * filters. Starts from the page saved on the phone (shown at once, refreshed at once) and saves
 * each new first page. FEED_UNAVAILABLE is not an error for the screen: Home then shows
 * trending with a quiet note.
 */
export function useFeed() {
  const enabled = useFeatureFlag('forYouFeed');
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const cached = enabled ? readFeedCache(userId) : null;
  const query = useInfiniteQuery<
    FeedPage,
    Error,
    InfiniteData<FeedPage>,
    readonly unknown[],
    string | undefined
  >({
    queryKey: queryKeys.feed(userId),
    enabled,
    initialPageParam: undefined,
    queryFn: async ({ pageParam, signal }) => {
      const page = await api.getFeed(pageParam ? { cursor: pageParam } : {}, { signal });
      if (!pageParam) writeFeedCache(userId, page);
      return page;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    initialData: cached ? { pages: [cached.page], pageParams: [undefined] } : undefined,
    initialDataUpdatedAt: cached?.savedAt,
    retry: (count, error) => !(isApiError(error) && error.code === 'FEED_UNAVAILABLE') && count < 2,
  });
  const unavailable = isApiError(query.error) && query.error.code === 'FEED_UNAVAILABLE';
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);
  const first = query.data?.pages[0];
  return {
    enabled,
    query,
    items,
    /** The server said to show trending (a 200 with `fallback`, or FEED_UNAVAILABLE). */
    fallback: first?.fallback === 'trending' || (unavailable && items.length === 0),
    note: first?.note ?? (unavailable ? (query.error?.message ?? null) : null),
    personalised: first?.personalised ?? false,
    caughtUp: !!query.data && !query.hasNextPage && first?.fallback !== 'trending',
  };
}

/** Pull to refresh for Home: refetch the feed from page 1 (old pages dropped). */
export function useResetFeed() {
  const client = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  return () => client.resetQueries({ queryKey: queryKeys.feed(userId), exact: true });
}
