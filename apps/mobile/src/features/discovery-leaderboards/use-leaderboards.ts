import type {
  CreatorLeaderboardPage,
  LeaderboardSettings,
  ProductLeaderboardPage,
} from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

export type LeaderboardTab = 'creators' | 'products';
export type LeaderboardPeriod = 'week' | 'month';

/**
 * GET /v1/leaderboards/creators and /products (R10, proposed). Rows, ranks, changes, badges
 * and "Your rank" are all the server's; the app never ranks or counts.
 */
export function useLeaderboard(
  tab: LeaderboardTab,
  period: LeaderboardPeriod,
  category: string | null,
) {
  return useInfiniteQuery<CreatorLeaderboardPage | ProductLeaderboardPage>({
    queryKey: queryKeys.leaderboard(tab, period, category),
    queryFn: ({ pageParam, signal }) => {
      const query = {
        period,
        ...(category ? { category } : {}),
        ...(pageParam ? { cursor: pageParam as string } : {}),
      };
      return tab === 'creators'
        ? api.listTopCreators(query, { signal })
        : api.listProductLeaderboard(query, { signal });
    },
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** PATCH /v1/me/store/leaderboard: the seller hides or shows their store and products. */
export function useLeaderboardOptOut() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: LeaderboardSettings) => api.updateLeaderboardSettings(body),
    onSuccess: (result) => {
      toast.show(result.message, 'success');
      void client.invalidateQueries({ queryKey: queryKeys.leaderboards });
      // The same choice as R12's privacy screen.
      void client.invalidateQueries({ queryKey: queryKeys.leaderboardsAll });
    },
    onError: (e) => toast.show(e.message, 'error'),
  });
}
