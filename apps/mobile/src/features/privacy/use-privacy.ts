import type { ConsentKey } from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { applyMe } from '@/features/profile/use-me';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

/** GET /v1/me/consents: the titles, descriptions and choices come from the server. */
export function useConsents() {
  return useQuery({ queryKey: queryKeys.consents, queryFn: () => api.getConsents() });
}

/** PATCH /v1/me/consents with only the key being changed. */
export function useUpdateConsent() {
  return useMutation({
    mutationFn: ({ key, granted }: { key: ConsentKey; granted: boolean }) =>
      api.updateConsents({ consents: { [key]: granted } }),
    onSuccess: (list, { key }) => {
      queryClient.setQueryData(queryKeys.consents, list);
      // R10: the For You feed changes with this choice; ask the server again (old pages go).
      if (key === 'personalisation') void queryClient.resetQueries({ queryKey: queryKeys.feedAll });
    },
  });
}

/** GET /v1/me/data-export, re-asked every few seconds while it is being prepared. */
export function useDataExport() {
  return useQuery({
    queryKey: queryKeys.dataExport,
    queryFn: () => api.getDataExport(),
    refetchInterval: (q) => (q.state.data?.status === 'pending' ? 2_000 : false),
    // The link is short-lived: always ask again rather than trust a cached one.
    staleTime: 0,
  });
}

export function useRequestExport() {
  return useMutation({
    mutationFn: () => api.requestDataExport(),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.dataExport, data),
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.dataExport }),
  });
}

/** GET /v1/me/deletion: waiting period, what's deleted and kept, blockers, and any schedule. */
export function useDeletionInfo() {
  return useQuery({ queryKey: queryKeys.deletion, queryFn: () => api.getDeletion() });
}

/** POST /v1/me/deletion/cancel (the Home banner). */
export function useCancelDeletion() {
  return useMutation({
    mutationFn: () => api.cancelDeletion(),
    onSuccess: (me) => {
      applyMe(me);
      void queryClient.invalidateQueries({ queryKey: queryKeys.deletion });
    },
  });
}
