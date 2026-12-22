import type { Onboarding } from '@nexa/api-contract';

import { useOnboarding, useUpdateOnboarding } from '@/features/onboarding/use-onboarding';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

import { useExplainers } from './use-explainers';

export const TRUST_SHEET_ID = 'sheet:how-buying-works';
/** R5 Part B: "How buying things works", before the first physical buy. */
export const PHYSICAL_TRUST_SHEET_ID = 'sheet:how-physical-buying-works';

export type TrustKind = 'buying' | 'physical';

/**
 * Should "How buying works" come before this buy? Only when the server says it hasn't been
 * seen and its text has loaded: if either is missing, buying goes straight on (never a dead
 * end). `markSeen` hides it at once and tells the server, so it never repeats on a new phone.
 */
export function useTrustGate(kind: TrustKind = 'buying') {
  const onboarding = useOnboarding();
  const text = useExplainers();
  const update = useUpdateOnboarding();
  const id = kind === 'physical' ? PHYSICAL_TRUST_SHEET_ID : TRUST_SHEET_ID;
  const hasText = kind === 'physical' ? !!text.data?.physicalTrustSheet : !!text.data;
  const needed = !!onboarding.data && hasText && !onboarding.data.seen.includes(id);

  const markSeen = () => {
    queryClient.setQueryData<Onboarding>(queryKeys.onboarding, (o) =>
      o && !o.seen.includes(id) ? { ...o, seen: [...o.seen, id] } : o,
    );
    update.mutate({ see: [id] });
  };

  /** Both answers are in (or failed): safe to decide without a flicker. */
  const ready = !onboarding.isPending && !text.isPending;
  return { needed, ready, markSeen };
}
