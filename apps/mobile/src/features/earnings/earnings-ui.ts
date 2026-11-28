import type { PayoutStatus } from '@nexa/api-contract';

import type { BadgeVariant } from '@/components/Badge';

/** Labels only: the statuses come from the server. */
export const payoutChip: Record<PayoutStatus, BadgeVariant> = {
  scheduled: 'neutral',
  processing: 'neutral',
  paid: 'success',
  failed: 'error',
  retrying: 'warning',
  frozen: 'error',
};

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Africa/Lagos',
  });

export const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  });

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Lagos',
  });
