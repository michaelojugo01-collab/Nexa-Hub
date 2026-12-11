import type { Onboarding } from '@nexa/api-contract';

import { useOnboarding, useUpdateOnboarding } from '@/features/onboarding/use-onboarding';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

import { useExplainers } from './use-explainers';

export const TRUST_SHEET_ID = 'sheet:how-buying-works';

/**
 * Should "How buying works" come before this buy? Only when the server says it hasn't been
 * seen and its text has loaded: if either is missing, buying goes straight on (never a dead
 * end). `markSeen` hides it at once and tells the server, so it never repeats on a new phone.
 */
export function useTrustGate() {
  const onboarding = useOnboarding();
  const text = useExplainers();
  const update = useUpdateOnboarding();
  const needed =
    !!onboarding.data && !!text.data && !onboarding.data.seen.includes(TRUST_SHEET_ID);

  const markSeen = () => {
    queryClient.setQueryData<Onboarding>(queryKeys.onboarding, (o) =>
      o && !o.seen.includes(TRUST_SHEET_ID) ? { ...o, seen: [...o.seen, TRUST_SHEET_ID] } : o,
    );
    update.mutate({ see: [TRUST_SHEET_ID] });
  };

  /** Both answers are in (or failed): safe to decide without a flicker. */
  const ready = !onboarding.isPending && !text.isPending;
  return { needed, ready, markSeen };
}
