import type { LeaderboardPrivacyUpdate } from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { isSeller } from '@/features/profile/is-seller';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

/** GET /v1/leaderboards: the tabs that are switched on, the months and the categories. */
export function useLeaderboardHub() {
  const on = useFeatureFlag('earnerLeaderboards');
  return useQuery({
    queryKey: queryKeys.leaderboardHub,
    queryFn: () => api.getLeaderboardHub(),
    enabled: on,
  });
}

/** GET /v1/leaderboards/earners: ranks, visible amounts and my rank, all from the server. */
export function useEarnerLeaderboard(month: string | null, category: string | null) {
  const on = useFeatureFlag('earnerLeaderboards');
  return useInfiniteQuery({
    queryKey: queryKeys.earnerLeaderboard(month, category),
    queryFn: ({ pageParam }) =>
      api.listEarnerLeaderboard({
        month: month ?? undefined,
        category: category ?? undefined,
        cursor: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
    placeholderData: keepPreviousData,
  });
}

/** GET /v1/me/leaderboard-privacy */
export function useLeaderboardPrivacy() {
  const on = useFeatureFlag('earnerLeaderboards');
  const seller = useAuthStore((s) => !!s.user && isSeller(s.user));
  return useQuery({
    queryKey: queryKeys.leaderboardPrivacy,
    queryFn: () => api.getLeaderboardPrivacy(),
    enabled: on && seller,
  });
}

/** PUT /v1/me/leaderboard-privacy: the answer carries the new preview. */
export function useUpdateLeaderboardPrivacy() {
  return useMutation({
    mutationFn: (body: LeaderboardPrivacyUpdate) => api.updateLeaderboardPrivacy(body),
    onSuccess: (privacy) => {
      queryClient.setQueryData(queryKeys.leaderboardPrivacy, privacy);
      void queryClient.invalidateQueries({ queryKey: queryKeys.earnerLeaderboards });
      // R10's Top and trending uses the same choice.
      void queryClient.invalidateQueries({ queryKey: queryKeys.leaderboards });
    },
  });
}

/** GET /v1/leaderboards/clippers (R14): checked views only, never an amount. */
export function useTopClippers(month: string | null) {
  const on = useFeatureFlag('earnerLeaderboards');
  return useInfiniteQuery({
    queryKey: queryKeys.topClippers(month),
    queryFn: ({ pageParam }) =>
      api.listTopClippers({ month: month ?? undefined, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: on,
    placeholderData: keepPreviousData,
  });
}

/** PUT /v1/leaderboards/clippers/me: on or off the board. */
export function useClipperPrivacy() {
  return useMutation({
    mutationFn: (hidden: boolean) => api.setClipperPrivacy(hidden),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.topClippersAll }),
  });
}
