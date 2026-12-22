import type { FeedPage } from '@nexa/api-contract';

import { onSignOut } from '@/lib/auth/sign-out';
import { jsonFile } from '@/lib/json-file';

/**
 * R10: the last first page of For You the server sent, saved on the phone so Home shows the
 * feed at once and refreshes it straight away (the target is "instant, then fresh"). One copy
 * per signed-in user (or the guest feed); deleted on sign-out. Its cursor is dropped: a saved
 * page is only shown, more pages always come from a fresh answer.
 */
type Saved = { userId: string | null; savedAt: number; page: FeedPage };

const file = jsonFile<Saved>('nexa-feed-v1.json');

export function readFeedCache(userId: string | null): Saved | null {
  const saved = file.read();
  if (!saved || saved.userId !== userId || !Array.isArray(saved.page?.data)) return null;
  return { ...saved, page: { ...saved.page, nextCursor: null } };
}

export function writeFeedCache(userId: string | null, page: FeedPage, savedAt = Date.now()) {
  file.write({ userId, savedAt, page });
}

export function clearFeedCache() {
  file.remove();
}

onSignOut(clearFeedCache);
