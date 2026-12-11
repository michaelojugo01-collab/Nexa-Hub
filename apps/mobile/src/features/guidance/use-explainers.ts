import type { ExplainerId } from '@nexa/api-contract';
import { useQuery } from '@tanstack/react-query';

import { publicApi } from '@/lib/api/client';
import { queryKeys } from '@/lib/api/query-keys';

/**
 * GET /v1/explainers (proposed, public): every piece of teaching text with the server's
 * numbers (fee, hold days, refund window, limits). The app never writes its own policy text.
 */
export function useExplainers() {
  return useQuery({
    queryKey: queryKeys.explainers,
    queryFn: () => publicApi.getExplainers(),
    staleTime: 60 * 60 * 1000,
  });
}

export function useExplainer(id: ExplainerId | null) {
  const q = useExplainers();
  return { ...q, explainer: id ? q.data?.explainers.find((e) => e.id === id) : undefined };
}
