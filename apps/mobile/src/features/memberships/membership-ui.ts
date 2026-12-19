import type { BadgeVariant } from '@/components/Badge';
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { SubscriptionStatus } from '@nexa/api-contract';
import type { ComponentProps } from 'react';

import { copy } from './copy';

type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * Words and badge style for a membership's state. Words only: whether the fan has access, what
 * they can do and every date come from the server (`canAccess`, `can`, `notice`).
 */
export function statusBadge(status: SubscriptionStatus): {
  label: string;
  variant: BadgeVariant;
  icon: IconName | undefined;
  className: string;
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
  // Neutral states get their own mark: a status is never words or colour alone.
  const icon: Partial<Record<SubscriptionStatus, IconName>> = {
    lapsed: 'close-circle',
    ended: 'close-circle',
    cancelled_active: 'pause-circle',
  };
  return {
    label: copy.status[status],
    variant: variant[status],
    icon: icon[status],
    className: 'self-start',
  };
}

/** "8 Jan 2027": the server's date, in words. */
export function longDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
