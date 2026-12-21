import type { StoreWhatsapp } from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/** GET /v1/me/store/whatsapp (R5 Part B, `whatsappOrderMessages`). */
export function useStoreWhatsapp() {
  const on = useFeatureFlag('whatsappOrderMessages');
  return useQuery({
    queryKey: queryKeys.storeWhatsapp,
    queryFn: () => api.getStoreWhatsapp(),
    enabled: on,
  });
}

const apply = (w: StoreWhatsapp) => queryClient.setQueryData(queryKeys.storeWhatsapp, w);

/** PUT /v1/me/store/whatsapp: the server sends a code to the number (null removes it). */
export function useStartStoreWhatsapp() {
  return useMutation({
    mutationFn: (phone: string | null) => api.startStoreWhatsapp(phone),
    onSuccess: apply,
  });
}

/** POST /v1/me/store/whatsapp/verify */
export function useVerifyStoreWhatsapp() {
  return useMutation({
    mutationFn: (v: { challengeId: string; code: string }) =>
      api.verifyStoreWhatsapp(v.challengeId, v.code),
    onSuccess: apply,
  });
}
