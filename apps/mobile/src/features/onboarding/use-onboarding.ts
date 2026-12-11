import type { Onboarding, OnboardingUpdate } from '@nexa/api-contract';
import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useAuthStore } from '@/stores/auth-store';

/** GET /v1/me/onboarding (proposed): intent, answers and the Home welcome card. */
export function useOnboarding() {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: queryKeys.onboarding,
    queryFn: () => api.getOnboarding(),
    enabled: signedIn,
  });
}

/** PATCH /v1/me/onboarding. The server's answer replaces the cache. */
export function useUpdateOnboarding() {
  return useMutation({
    mutationFn: (body: OnboardingUpdate) => api.updateOnboarding(body),
    onSuccess: (onboarding: Onboarding) => {
      queryClient.setQueryData(queryKeys.onboarding, onboarding);
    },
  });
}
