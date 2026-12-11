import type { TipSettingsUpdate } from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/** GET /v1/stores/{slug}/tip-settings (R1): whether to show Tip, the presets and limits. */
export function useStoreTipSettings(slug: string) {
  const on = useFeatureFlag('tips');
  return useQuery({
    queryKey: queryKeys.storeTipSettings(slug),
    queryFn: () => api.getStoreTipSettings(slug),
    enabled: on && slug.length > 0,
  });
}

/** GET /v1/stores/{slug}/supporters (R1): ranks and names only, one month at a time. */
export function useTopSupporters(slug: string, month: string | null, limit?: number) {
  const on = useFeatureFlag('tips');
  return useInfiniteQuery({
    queryKey: [...queryKeys.supporters(slug, month), limit ?? 'all'],
    queryFn: ({ pageParam }) =>
      api.listTopSupporters(slug, {
        ...(month ? { month } : {}),
        ...(limit ? { limit } : {}),
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (limit ? undefined : (last.nextCursor ?? undefined)),
    placeholderData: keepPreviousData,
    enabled: on && slug.length > 0,
  });
}

/** GET /v1/me/tip-settings (R1, seller). */
export function useMyTipSettings() {
  const on = useFeatureFlag('tips');
  return useQuery({
    queryKey: queryKeys.myTipSettings,
    queryFn: () => api.getMyTipSettings(),
    enabled: on,
  });
}

/** PATCH /v1/me/tip-settings (R1, seller). */
export function useUpdateMyTipSettings() {
  return useMutation({
    mutationFn: (body: TipSettingsUpdate) => api.updateMyTipSettings(body),
    onSuccess: (settings) => {
      queryClient.setQueryData(queryKeys.myTipSettings, settings);
      void queryClient.invalidateQueries({ queryKey: ['tips', 'store'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.sellerChecklist });
    },
  });
}

/** GET /v1/me/tips/{id} (R1, seller): one tip received (the "New tip" notification opens it). */
export function useReceivedTip(id: string) {
  return useQuery({
    queryKey: queryKeys.receivedTip(id),
    queryFn: () => api.getReceivedTip(id),
    enabled: id.length > 0,
  });
}
