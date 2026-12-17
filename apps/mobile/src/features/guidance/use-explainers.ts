import type { ExplainerId } from '@nexa/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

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

/**
 * One explainer. The document is cached for an hour, so one the server added since (a release
 * flag turned on during the session) is asked for once more before the sheet shows its error.
 */
export function useExplainer(id: ExplainerId | null) {
  const q = useExplainers();
  const explainer = id ? q.data?.explainers.find((e) => e.id === id) : undefined;
  const missing = !!id && !!q.data && !explainer;
  const [checked, setChecked] = useState<ExplainerId | null>(null);
  const { refetch } = q;
  useEffect(() => {
    if (!missing || !id) return;
    let live = true;
    void refetch().finally(() => live && setChecked(id));
    return () => {
      live = false;
    };
  }, [missing, id, refetch]);
  return { ...q, explainer, isPending: q.isPending || (missing && checked !== id) };
}
