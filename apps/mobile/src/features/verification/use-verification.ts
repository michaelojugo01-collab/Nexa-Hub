import type { Verification, VerificationDocumentAttach } from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

/** GET /v1/me/verification: the tier, limit, next step and statuses, all from the server. */
export function useVerification() {
  return useQuery({
    queryKey: queryKeys.verification,
    queryFn: () => api.getVerification(),
  });
}

/** Keep the screens and the earnings figures in step after the server answers. */
export function applyVerification(v: Verification) {
  queryClient.setQueryData(queryKeys.verification, v);
  void queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
  // R8: referral pay waits for a verified identity.
  void queryClient.invalidateQueries({ queryKey: queryKeys.referrals });
}

/** POST /v1/me/verification/documents (no personal numbers in the variables: kind + upload id). */
export function useAttachDocument() {
  return useMutation({
    mutationFn: (body: VerificationDocumentAttach) => api.attachVerificationDocument(body),
    onSuccess: applyVerification,
  });
}

/** POST /v1/me/verification/tier2 */
export function useSubmitTier2() {
  return useMutation({
    mutationFn: () => api.submitTier2Verification(),
    onSuccess: applyVerification,
    onError: () => void queryClient.invalidateQueries({ queryKey: queryKeys.verification }),
  });
}
