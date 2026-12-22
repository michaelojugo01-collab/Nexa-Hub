import type { AnalyticsRangeQuery, TrackingLinkCreate } from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/** Tracking link stats use the analytics range (no compare). */
const plain = ({ compare: _compare, ...rest }: AnalyticsRangeQuery) => rest;

/** GET /v1/tracking-links (20 per page; stats for the range, from the server). */
export function useTrackingLinks(archived: boolean, range: AnalyticsRangeQuery) {
  const on = useFeatureFlag('vendorAnalytics');
  return useInfiniteQuery({
    queryKey: queryKeys.trackingLinks(archived, range),
    queryFn: ({ pageParam, signal }) =>
      api.listTrackingLinks({ ...plain(range), archived, cursor: pageParam }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    enabled: on,
  });
}

/** GET /v1/tracking-links/{id} */
export function useTrackingLink(id: string, range: AnalyticsRangeQuery) {
  const on = useFeatureFlag('vendorAnalytics');
  return useQuery({
    queryKey: queryKeys.trackingLink(id, range),
    queryFn: ({ signal }) => api.getTrackingLink(id, plain(range), { signal }),
    placeholderData: keepPreviousData,
    enabled: on && !!id,
  });
}

const refresh = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: ['analytics', 'tracking-links'] }),
    queryClient.invalidateQueries({ queryKey: ['analytics', 'tracking-link'] }),
  ]);

/** POST /v1/tracking-links */
export function useCreateTrackingLink() {
  return useMutation({
    mutationFn: (body: TrackingLinkCreate) => api.createTrackingLink(body),
    onSuccess: () => void refresh(),
  });
}

/** POST /v1/tracking-links/{id}/archive */
export function useArchiveTrackingLink() {
  return useMutation({
    mutationFn: (id: string) => api.archiveTrackingLink(id),
    onSuccess: () => void refresh(),
  });
}
