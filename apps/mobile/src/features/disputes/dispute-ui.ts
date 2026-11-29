import type { DisputeStatus } from '@nexa/api-contract';

import type { BadgeVariant } from '@/components/Badge';

/**
 * Display helpers for the server's dispute data. Only formatting: what is allowed, by when
 * and for how much always comes from the server.
 */

export const statusVariant: Record<DisputeStatus, BadgeVariant> = {
  requested: 'warning',
  seller_approved: 'success',
  seller_declined: 'error',
  escalated: 'warning',
  decided_refund: 'success',
  decided_no_refund: 'neutral',
  refunding: 'success',
  refunded: 'success',
  refund_failed: 'error',
  closed: 'neutral',
  cancelled: 'neutral',
  chargeback_open: 'error',
};

/** "Tue 14:00" (the phone's time zone). */
export function deadlineWords(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${day} ${time}`;
}

/** "3 Dec" */
export function dayWords(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** "3 Dec, 14:05" */
export function whenWords(iso: string) {
  const d = new Date(iso);
  return `${dayWords(iso)}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/** "38 h" / "45 min" until the server's deadline (a label, not a rule). */
export function timeLeftWords(iso: string, now = Date.now()) {
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return '0 min';
  const hours = Math.floor(ms / 3_600_000);
  return hours >= 1 ? `${hours} h` : `${Math.max(1, Math.ceil(ms / 60_000))} min`;
}
