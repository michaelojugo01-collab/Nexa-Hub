import type {
  AnalyticsDashboardUpdate,
  AnalyticsProductsQuery,
  AnalyticsDimension,
  AnalyticsRangeQuery,
  AnalyticsBucket,
  AnalyticsScope,
  AnalyticsSection,
} from '@nexa/api-contract';
import { isApiError } from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFlagByName } from '@/lib/flags';
import { errorMessage } from '@/lib/api/error-message';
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

/** New and returning buyers, top buyers. `physical` (R6): physical orders only. */
export function useAnalyticsCustomers(range: AnalyticsRangeQuery, scope: AnalyticsScope = 'all') {
  return useQuery({
    queryKey: queryKeys.analyticsCustomers(range, scope),
    queryFn: ({ signal }) =>
      api.getAnalyticsCustomers(scope === 'all' ? range : { ...range, scope }, { signal }),
    placeholderData: keepPreviousData,
  });
}

/** The server's tips: for the overview, or for one physical section (R6). */
export function useAnalyticsInsights(
  range: AnalyticsRangeQuery,
  section: AnalyticsSection | null = null,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.analyticsInsights(range, section),
    queryFn: ({ signal }) =>
      api.listAnalyticsInsights(section ? { ...range, section } : range, { signal }),
    enabled,
    select: (page) => page.data,
  });
}

export function useDismissInsight() {
  return useMutation({
    mutationFn: (id: string) => api.dismissAnalyticsInsight(id),
    onMutate: (id) => {
      const key = { queryKey: ['analytics', 'insights'] };
      const before = queryClient.getQueriesData<{ data: { id: string }[] }>(key);
      queryClient.setQueriesData<{ data: { id: string }[] }>(key, (page) =>
        page ? { ...page, data: page.data.filter((i) => i.id !== id) } : page,
      );
      return { before };
    },
    // Not saved: the tip comes back, with the reason.
    onError: (error, _id, context) => {
      context?.before.forEach(([key, page]) => queryClient.setQueryData(key, page));
      toast.show(errorMessage(error), 'error');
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

const retryUnlessProcessing = (count: number, error: Error) =>
  !isProcessing(error) && count < 2 && (!isApiError(error) || error.isRetryable);

/**
 * Traffic & conversion: views → buy taps → checkouts → paid (estimated, server's rates).
 * `cart` (R6): views → added to cart → checkouts → paid, for physical products.
 */
export function useAnalyticsFunnel(
  range: AnalyticsRangeQuery,
  productId: string | null = null,
  funnel: 'buy' | 'cart' = 'buy',
) {
  return useQuery({
    queryKey: queryKeys.analyticsFunnel(range, productId, funnel),
    queryFn: ({ signal }) =>
      api.getAnalyticsFunnel(
        {
          ...range,
          productId: productId ?? undefined,
          ...(funnel === 'cart' ? { funnel } : {}),
        },
        { signal },
      ),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => processingInterval(q.state.error),
    retry: retryUnlessProcessing,
  });
}

export function useAnalyticsSources(range: AnalyticsRangeQuery) {
  return useQuery({
    queryKey: queryKeys.analyticsSources(range),
    queryFn: ({ signal }) => api.getAnalyticsSources(range, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => processingInterval(q.state.error),
    retry: retryUnlessProcessing,
  });
}

export function useAnalyticsHeatmap(range: AnalyticsRangeQuery, metric: 'orders' | 'gross_sales') {
  return useQuery({
    queryKey: queryKeys.analyticsHeatmap(range, metric),
    queryFn: ({ signal }) => api.getAnalyticsHeatmap({ ...range, metric }, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => processingInterval(q.state.error),
    retry: retryUnlessProcessing,
  });
}

/** The products table: the server sorts, searches and pages; the app shows its order. */
export function useAnalyticsProducts(query: Omit<AnalyticsProductsQuery, 'cursor' | 'limit'>) {
  return useInfiniteQuery({
    queryKey: queryKeys.analyticsProducts(query),
    queryFn: ({ pageParam, signal }) =>
      api.listAnalyticsProducts({ ...query, cursor: pageParam, limit: 20 }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    retry: retryUnlessProcessing,
  });
}

export function useAnalyticsProduct(id: string, range: AnalyticsRangeQuery) {
  return useQuery({
    queryKey: queryKeys.analyticsProduct(id, range),
    queryFn: ({ signal }) => api.getAnalyticsProduct(id, range, { signal }),
    enabled: !!id,
    placeholderData: keepPreviousData,
    refetchInterval: (q) => processingInterval(q.state.error),
    retry: retryUnlessProcessing,
  });
}

/** R6: physical items to restock soon (the server's order and words; not tied to a range). */
export function useAnalyticsRestock() {
  return useQuery({
    queryKey: queryKeys.analyticsRestock,
    queryFn: ({ signal }) => api.getAnalyticsRestock({ signal }),
    retry: retryUnlessProcessing,
  });
}

/** R6: buyers by state, or by local government area inside one state (never more exact). */
export function useAnalyticsAreas(range: AnalyticsRangeQuery, state: string | null) {
  const { compare: _c, ...rest } = range;
  return useQuery({
    queryKey: queryKeys.analyticsAreas(range, state),
    queryFn: ({ signal }) =>
      api.getAnalyticsAreas({ ...rest, state: state ?? undefined }, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => processingInterval(q.state.error),
    retry: retryUnlessProcessing,
  });
}

/** R6: how long each delivery stage takes, on-time rate, methods, couriers and tips. */
export function useAnalyticsDelivery(range: AnalyticsRangeQuery) {
  return useQuery({
    queryKey: queryKeys.analyticsDelivery(range),
    queryFn: ({ signal }) => api.getAnalyticsDelivery(range, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => processingInterval(q.state.error),
    retry: retryUnlessProcessing,
  });
}
