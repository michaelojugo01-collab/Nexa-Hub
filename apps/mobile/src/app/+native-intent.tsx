import { rememberReferral } from '@/features/onboarding/referral-store';
import { mapIncomingLink } from '@/lib/incoming-link';
import { logger } from '@/lib/logger';

/** Rewrites links that open the app (universal links, App Links, nexahub://) to app routes. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const mapped = mapIncomingLink(path);
    rememberReferral(mapped);
    return mapped;
  } catch (error) {
    logger.warn('Could not map incoming link', error);
    return '/';
  }
}
