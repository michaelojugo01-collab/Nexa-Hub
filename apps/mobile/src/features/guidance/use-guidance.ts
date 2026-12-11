import type { AnnouncementPlacement, ExplainerKey } from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

/** GET /v1/announcements?placement= (proposed): the server decides which cards show (flags). */
export function useAnnouncements(placement: AnnouncementPlacement) {
  return useQuery({
    queryKey: queryKeys.announcements(placement),
    queryFn: () => api.listAnnouncements(placement),
  });
}

/** POST /v1/announcements/{id}/dismiss: gone for good, on every device. */
export function useDismissAnnouncement(placement: AnnouncementPlacement) {
  return useMutation({
    mutationFn: (id: string) => api.dismissAnnouncement(id),
    onMutate: (id) => {
      queryClient.setQueryData(
        queryKeys.announcements(placement),
        (page: Awaited<ReturnType<typeof api.listAnnouncements>> | undefined) =>
          page ? { ...page, data: page.data.filter((a) => a.id !== id) } : page,
      );
    },
    onSettled: () =>
      void queryClient.invalidateQueries({ queryKey: queryKeys.announcements(placement) }),
  });
}

/** GET /v1/me/seller-checklist (proposed): the steps and which are done, all the server's. */
export function useSellerChecklist() {
  return useQuery({
    queryKey: queryKeys.sellerChecklist,
    queryFn: () => api.getSellerChecklist(),
  });
}

/** GET /v1/explainers/{key} (proposed): words and a worked example with the server's numbers. */
export function useExplainer(key: ExplainerKey, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.explainer(key),
    queryFn: () => api.getExplainer(key),
    enabled,
  });
}
