import { useEffect } from 'react';

import { track, type FunnelStep } from '@/lib/analytics';

/** Onboarding Phase 5: says an onboarding screen was shown (once per mount). */
export function useFunnelStep(step: FunnelStep) {
  useEffect(() => {
    track('onboarding_step_viewed', { step });
  }, [step]);
}
