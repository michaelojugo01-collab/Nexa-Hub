import type {
  MembershipSettings,
  TierArchiveRequest,
  TierCreate,
  TierUpdate,
} from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/** After any tier change: the creator's tiers and every public tier read. */
function refreshTiers() {
  void queryClient.invalidateQueries({ queryKey: queryKeys.myTiers });
  void queryClient.invalidateQueries({ queryKey: ['memberships', 'store'] });
}

/** GET /v1/me/store/tiers (R3, creator). */
export function useMyTiers() {
  const on = useFeatureFlag('memberships');
  return useQuery({
    queryKey: queryKeys.myTiers,
    queryFn: () => api.listMyTiers(),
    enabled: on,
  });
}

/** POST /v1/me/store/tiers */
export function useCreateTier() {
  return useMutation({
    mutationFn: (body: TierCreate) => api.createTier(body),
    onSuccess: refreshTiers,
  });
}

/** PATCH /v1/me/store/tiers/{id} (TIER_PRICE_CHANGE_CONFIRM asks the creator first). */
export function useUpdateTier() {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: TierUpdate }) => api.updateTier(id, body),
    onSuccess: refreshTiers,
  });
}

/** POST /v1/me/store/tiers/{id}/archive (TIER_ARCHIVE_CONFIRM asks first when it has members). */
export function useArchiveTier() {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: TierArchiveRequest }) =>
      api.archiveTier(id, body),
    onSuccess: refreshTiers,
  });
}

/** PUT /v1/me/store/tiers/order */
export function useReorderTiers() {
  return useMutation({
    mutationFn: (tierIds: string[]) => api.reorderTiers({ tierIds }),
    onSuccess: (page) => {
      queryClient.setQueryData(queryKeys.myTiers, page);
      void queryClient.invalidateQueries({ queryKey: ['memberships', 'store'] });
    },
  });
}

/** PATCH /v1/me/store/membership-settings (R3-14: show or hide the public member count). */
export function useUpdateMembershipSettings() {
  return useMutation({
    mutationFn: (body: MembershipSettings) => api.updateMembershipSettings(body),
    onSuccess: refreshTiers,
  });
}
