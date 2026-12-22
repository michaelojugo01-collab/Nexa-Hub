import type { EarnerCardFigure } from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { isSeller } from '@/features/profile/is-seller';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

/** Levels are on, and this person sells (levels are for sellers). */
export function useEarnerOn() {
  const flag = useFeatureFlag('earnerLevels');
  const seller = useAuthStore((s) => !!s.user && isSeller(s.user));
  return flag && seller;
}

/** GET /v1/me/earner: level, volume, next line and progress, all worked out by the server. */
export function useEarner() {
  const enabled = useEarnerOn();
  return useQuery({ queryKey: queryKeys.earner, queryFn: () => api.getMyEarner(), enabled });
}

/** GET /v1/me/earner/history */
export function useEarnerHistory() {
  const enabled = useEarnerOn();
  return useInfiniteQuery({
    queryKey: queryKeys.earnerHistory,
    queryFn: ({ pageParam }) => api.listMyLevelEvents({ cursor: pageParam, limit: 10 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

/** GET /v1/me/earner/card with only the figures switched on (none by default). */
export function useEarnerCard(show: EarnerCardFigure['key'][]) {
  const enabled = useEarnerOn();
  return useQuery({
    queryKey: queryKeys.earnerCard([...show].sort().join(',')),
    queryFn: () => api.getMyEarnerCard(show),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** POST /v1/me/earner/level-ups/{id}/seen */
export function useMarkLevelUpSeen() {
  return useMutation({
    mutationFn: (id: string) => api.markLevelUpSeen(id),
    onSuccess: (me) => queryClient.setQueryData(queryKeys.earner, me),
  });
}

/** Ask the server again (a level-up notification arrived, a pull to refresh). */
export function refreshEarner() {
  return queryClient.invalidateQueries({ queryKey: queryKeys.earnerAll });
}
