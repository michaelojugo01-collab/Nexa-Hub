import { rememberLinkTag } from '@/features/attribution/attribution-store';
import { rememberLinkDestination } from '@/features/guest/remember-link';
import { rememberReferral } from '@/features/onboarding/referral-store';
import { mapIncomingLink } from '@/lib/incoming-link';
import { logger } from '@/lib/logger';

/** Rewrites links that open the app (universal links, App Links, nexahub://) to app routes. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const mapped = mapIncomingLink(path);
    rememberReferral(mapped);
    // R6: a tagged link (utm_* / nxl) is kept and its click posted (behind vendorAnalytics).
    rememberLinkTag(mapped);
    rememberLinkDestination(mapped);
    return mapped;
  } catch (error) {
    logger.warn('Could not map incoming link', error);
    return '/';
  }
}
