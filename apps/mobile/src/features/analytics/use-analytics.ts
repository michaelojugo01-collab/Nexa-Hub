import type {
  AnalyticsDashboardUpdate,
  AnalyticsDimension,
  AnalyticsRangeQuery,
  AnalyticsBucket,
} from '@nexa/api-contract';
import { isApiError } from '@nexa/api-contract';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFlagByName } from '@/lib/flags';
import { toast } from '@/stores/toast-store';

/** DATA_NOT_READY: the server is still preparing the figures; ask again after it says. */
export const isProcessing = (error: unknown) =>
  isApiError(error) && error.code === 'DATA_NOT_READY';
const processingInterval = (error: unknown) =>
  isProcessing(error) && isApiError(error)
    ? ((error.details as { retryAfterSec?: number } | null)?.retryAfterSec ?? 30) * 1000
    : false;

/** The metric catalogue, without metrics whose release module is switched off. */
export function useMetricCatalogue() {
  const flagOn = useFlagByName();
  const query = useQuery({
    queryKey: queryKeys.analyticsMetrics,
    queryFn: () => api.listAnalyticsMetrics(),
    staleTime: 60 * 60_000,
    select: (page) => page.data,
  });
  const visible = useMemo(() => query.data?.filter((m) => flagOn(m.flag)), [query.data, flagOn]);
  return { ...query, data: visible, byKey: (key: string) => visible?.find((m) => m.key === key) };
}

export function useAnalyticsSummary(keys: string[], range: AnalyticsRangeQuery, enabled = true) {
  return useQuery({
    queryKey: queryKeys.analyticsSummary(keys, range),
    queryFn: ({ signal }) => api.getAnalyticsSummary(keys, range, { signal }),
    enabled: enabled && keys.length > 0,
    placeholderData: keepPreviousData,
    refetchInterval: (q) => processingInterval(q.state.error),
    retry: (count, error) =>
      !isProcessing(error) && count < 2 && (!isApiError(error) || error.isRetryable),
  });
}

export function useAnalyticsTimeseries(
  metric: string,
  range: AnalyticsRangeQuery,
  bucket: AnalyticsBucket | null = null,
  breakdown: AnalyticsDimension | null = null,
) {
  return useQuery({
    queryKey: queryKeys.analyticsTimeseries(metric, range, bucket, breakdown),
    queryFn: ({ signal }) =>
      api.getAnalyticsTimeseries(
        { metric, ...range, bucket: bucket ?? undefined, breakdown: breakdown ?? undefined },
        { signal },
      ),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => processingInterval(q.state.error),
    retry: (count, error) =>
      !isProcessing(error) && count < 2 && (!isApiError(error) || error.isRetryable),
  });
}

export function useAnalyticsBreakdown(
  metric: string,
  by: AnalyticsDimension,
  range: AnalyticsRangeQuery,
) {
  const { compare: _c, ...rest } = range;
  return useQuery({
    queryKey: queryKeys.analyticsBreakdown(metric, by, range),
    queryFn: ({ signal }) => api.getAnalyticsBreakdown({ metric, by, ...rest }, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsCustomers(range: AnalyticsRangeQuery) {
  return useQuery({
    queryKey: queryKeys.analyticsCustomers(range),
    queryFn: ({ signal }) => api.getAnalyticsCustomers(range, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsInsights(range: AnalyticsRangeQuery) {
  return useQuery({
    queryKey: queryKeys.analyticsInsights(range),
    queryFn: ({ signal }) => api.listAnalyticsInsights(range, { signal }),
    select: (page) => page.data,
  });
}

export function useDismissInsight() {
  return useMutation({
    mutationFn: (id: string) => api.dismissAnalyticsInsight(id),
    onMutate: (id) => {
      queryClient.setQueriesData<{ data: { id: string }[] }>(
        { queryKey: ['analytics', 'insights'] },
        (page) => (page ? { ...page, data: page.data.filter((i) => i.id !== id) } : page),
      );
    },
  });
}

export function useDashboardLayout() {
  return useQuery({
    queryKey: queryKeys.analyticsDashboard,
    queryFn: () => api.getAnalyticsDashboard(),
  });
}

export function useSaveLayout() {
  return useMutation({
    mutationFn: (body: AnalyticsDashboardUpdate) => api.saveAnalyticsDashboard(body),
    onSuccess: (layout) => queryClient.setQueryData(queryKeys.analyticsDashboard, layout),
    onError: (error) =>
      toast.show(
        isApiError(error) ? error.message : 'Couldn’t save your layout. Try again.',
        'error',
      ),
  });
}
