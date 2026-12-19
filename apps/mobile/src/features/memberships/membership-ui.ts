import type { BadgeVariant } from '@/components/Badge';
import type { SubscriptionStatus } from '@nexa/api-contract';

import { copy } from './copy';

/**
 * Words and badge style for a membership's state. Words only: whether the fan has access, what
 * they can do and every date come from the server (`canAccess`, `can`, `notice`).
 */
export function statusBadge(status: SubscriptionStatus): {
  label: string;
  variant: BadgeVariant;
} {
  const variant: Record<SubscriptionStatus, BadgeVariant> = {
    pending: 'warning',
    active: 'success',
    renewing: 'info',
    past_due: 'warning',
    lapsed: 'neutral',
    cancelled_active: 'neutral',
    ended: 'neutral',
  };
  return { label: copy.status[status], variant: variant[status] };
}

/** "8 Jan 2027": the server's date, in words. */
export function longDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
