import type { MyAirdropPage } from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/** GET /v1/me/airdrops (R12): newest first; the first page is enough to find a new one. */
export function useAirdrops() {
  const on = useFeatureFlag('airdrops');
  return useQuery({
    queryKey: queryKeys.airdrops,
    queryFn: () => api.listMyAirdrops(),
    enabled: on,
  });
}

/** POST /v1/me/airdrops/{id}/seen: the moment shows once, on any phone. */
export function useMarkAirdropSeen() {
  return useMutation({
    mutationFn: (id: string) => api.markAirdropSeen(id),
    onSuccess: (airdrop) =>
      queryClient.setQueryData<MyAirdropPage>(
        queryKeys.airdrops,
        (page) =>
          page && { ...page, data: page.data.map((a) => (a.id === airdrop.id ? airdrop : a)) },
      ),
  });
}
