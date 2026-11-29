import type { DiscoverHome } from '@nexa/api-contract';

import { onSignOut } from '@/lib/auth/sign-out';
import { jsonFile } from '@/lib/json-file';

/**
 * The last Home the server sent, saved on the phone (F10), so Home opens at once and still
 * shows something offline ("You're offline. Showing what we loaded earlier."). One copy per
 * signed-in user (Home can include "From stores you follow"); deleted on sign-out.
 */
type Saved = { userId: string | null; savedAt: number; home: DiscoverHome };

const file = jsonFile<Saved>('nexa-home-v1.json');

export function readHomeCache(userId: string | null): Saved | null {
  const saved = file.read();
  if (!saved || saved.userId !== userId || !Array.isArray(saved.home?.sections)) return null;
  return saved;
}

export function writeHomeCache(userId: string | null, home: DiscoverHome, savedAt = Date.now()) {
  file.write({ userId, savedAt, home });
}

export function clearHomeCache() {
  file.remove();
}

onSignOut(clearHomeCache);
