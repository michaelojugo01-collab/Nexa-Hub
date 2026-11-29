import { create } from 'zustand';

import { onSignOut } from '@/lib/auth/sign-out';
import { jsonFile } from '@/lib/json-file';

/** Recent searches stay on this phone only (no endpoint): the last 10, newest first. */
export const RECENT_SEARCHES_MAX = 10;

const file = jsonFile<string[]>('nexa-recent-searches-v1.json');

type RecentSearches = {
  items: string[];
  add: (query: string) => void;
  remove: (query: string) => void;
  clear: () => void;
};

const clean = (q: string) => q.trim().replace(/\s+/g, ' ');

export const useRecentSearches = create<RecentSearches>((set, get) => ({
  items: (file.read() ?? []).slice(0, RECENT_SEARCHES_MAX),
  add: (query) => {
    const q = clean(query);
    if (q.length < 2) return;
    const items = [q, ...get().items.filter((i) => i.toLowerCase() !== q.toLowerCase())].slice(
      0,
      RECENT_SEARCHES_MAX,
    );
    set({ items });
    file.write(items);
  },
  remove: (query) => {
    const items = get().items.filter((i) => i !== query);
    set({ items });
    file.write(items);
  },
  clear: () => {
    set({ items: [] });
    file.remove();
  },
}));

// What someone searched for is personal: it goes when they sign out.
onSignOut(() => useRecentSearches.getState().clear());
