import type { FeedItem } from '@nexa/api-contract';

import { isKnownFeedItem } from './FeedCard';

/** The rows the For You part of Home draws, after the server's F10 sections. */
export type FeedRow =
  | { kind: 'feed-heading'; key: string; personalised: boolean }
  | { kind: 'feed-note'; key: string; text: string }
  | { kind: 'feed-item'; key: string; item: FeedItem; position: number }
  | { kind: 'feed-more'; key: string; state: 'loading' | 'error' }
  | { kind: 'feed-trending'; key: string }
  | { kind: 'feed-caught-up'; key: string };

/**
 * Turns the server's pages into rows, in the server's order. Only drawing decisions: skip kinds
 * this app can't draw (e.g. `service` before R9) and cards the person just dismissed (the
 * server already left them out of later pages). No scoring, ranking or seller limits here.
 */
export function toFeedRows(input: {
  items: FeedItem[];
  hidden: Record<string, true>;
  personalised: boolean;
  note: string | null;
  loadingMore: boolean;
  moreError: boolean;
  caughtUp: boolean;
}): FeedRow[] {
  const rows: FeedRow[] = [
    { kind: 'feed-heading', key: 'feed-heading', personalised: input.personalised },
  ];
  if (input.note) rows.push({ kind: 'feed-note', key: 'feed-note', text: input.note });
  // No feed at all (FEED_UNAVAILABLE): the note promises what's trending, so show that list.
  if (input.note && !input.items.length) {
    rows.push({ kind: 'feed-trending', key: 'feed-trending' });
    return rows;
  }
  input.items.forEach((item, position) => {
    if (!isKnownFeedItem(item) || input.hidden[item.id]) return;
    rows.push({ kind: 'feed-item', key: `feed-${item.id}`, item, position });
  });
  if (input.moreError) rows.push({ kind: 'feed-more', key: 'feed-more', state: 'error' });
  else if (input.loadingMore) rows.push({ kind: 'feed-more', key: 'feed-more', state: 'loading' });
  else if (input.caughtUp) rows.push({ kind: 'feed-caught-up', key: 'feed-caught-up' });
  return rows;
}
