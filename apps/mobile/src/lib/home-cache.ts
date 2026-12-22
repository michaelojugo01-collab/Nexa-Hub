import type { DiscoverHome } from '@nexa/api-contract';

import { onSignOut } from '@/lib/auth/sign-out';
import { jsonFile } from '@/lib/json-file';

/**
 * The last Home the server sent, saved on the phone (F10), so Home opens at once and still
 * shows something offline ("You're offline. Showing what we loaded earlier."). One copy per
 * signed-in user (Home can include "From stores you follow"); deleted on sign-out.
 *
 * R3: posts ("From creators you support") are never saved. Members-only text must not be
 * shown from the phone once access ends, so that section only ever comes from the server.
 */
const NEVER_SAVED = new Set<string>(['from_creators_you_support']);

function withoutPosts(home: DiscoverHome): DiscoverHome {
  return { ...home, sections: home.sections.filter((s) => !NEVER_SAVED.has(s?.type)) };
}

type Saved = { userId: string | null; savedAt: number; home: DiscoverHome };

const file = jsonFile<Saved>('nexa-home-v1.json');

export function readHomeCache(userId: string | null): Saved | null {
  const saved = file.read();
  if (!saved || saved.userId !== userId || !Array.isArray(saved.home?.sections)) return null;
  return { ...saved, home: withoutPosts(saved.home) };
}

export function writeHomeCache(userId: string | null, home: DiscoverHome, savedAt = Date.now()) {
  file.write({ userId, savedAt, home: withoutPosts(home) });
}

export function clearHomeCache() {
  file.remove();
}

onSignOut(clearHomeCache);
