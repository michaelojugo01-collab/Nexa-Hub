import type { EventState } from '@nexa/api-contract';
import type { QueryClient } from '@tanstack/react-query';

export const EVENT_VARIANT: Record<
  EventState,
  'neutral' | 'success' | 'warning' | 'error' | 'outline'
> = {
  draft: 'outline',
  in_review: 'warning',
  rejected: 'error',
  published: 'success',
  sales_paused: 'warning',
  sold_out: 'neutral',
  postponed: 'warning',
  cancelled: 'error',
  live: 'success',
  ended: 'neutral',
  settled: 'outline',
};
/** For the filter; an event itself shows the server's own label. Drafts never come here. */
export const EVENT_LABEL: Partial<Record<EventState, string>> = {
  in_review: 'In review',
  rejected: 'Not approved',
  published: 'On sale',
  sales_paused: 'Sales paused',
  sold_out: 'Sold out',
  postponed: 'Postponed',
  cancelled: 'Cancelled',
  live: 'Happening now',
  ended: 'Ended',
  settled: 'Settled',
};

/** A decision can move money and is always audited. */
export function refreshEvents(queryClient: QueryClient) {
  for (const key of ['events', 'ledger', 'audit', 'disputes'])
    void queryClient.invalidateQueries({ queryKey: ['admin', key] });
}
