import {
  parseLinkTag,
  type AttributionEntry,
  type AttributionInput,
  type EventSource,
  type LinkTag,
} from '@nexa/api-contract';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { publicApi } from '@/lib/api/client';
import { secureStorage } from '@/lib/auth/secure-storage';
import { onSignOut } from '@/lib/auth/sign-out';
import { anonymousId } from '@/lib/events/queue';
import { readFlag } from '@/lib/flags';
import { logger } from '@/lib/logger';

/**
 * R6 order source attribution (docs/decisions.md 2026-12-21 R6). The app only KEEPS and SENDS:
 * - a tagged link that opened the app (utm_* / nxl) is posted to POST /v1/links/clicks; the
 *   last one is kept in secure storage as { clickId, tag, taggedAt } (a newer one replaces it);
 * - the in-app screen the buyer came from (`entry`);
 * and sends both as `attribution` with cart adds, physical checkout and POST /v1/orders. The
 * server applies the rule (last tagged click within 7 days, else Direct by entry) and stores the
 * result on the order. The app never decides a source. Behind `vendorAnalytics`.
 */

export type KeptTag = { clickId: string | null; tag: LinkTag; taggedAt: string };

type AttributionState = {
  kept: KeptTag | null;
  entry: AttributionEntry;
  hydrated: boolean;
};

export const useAttributionStore = create<AttributionState>(() => ({
  kept: null,
  entry: 'other',
  hydrated: false,
}));

const ENTRIES: Record<string, AttributionEntry> = {
  search: 'search',
  home: 'home',
  discover: 'discover',
  store_page: 'store_page',
  product_page: 'product_page',
};

/** The F11 source of a product or store opening → the entry the server understands. */
export function entryOf(source: EventSource | null | undefined): AttributionEntry {
  return (source && ENTRIES[source]) || 'other';
}

/** Remembers where the buyer came from (the product or store page they are on). */
export function setAttributionEntry(source: EventSource | null | undefined) {
  useAttributionStore.setState({ entry: entryOf(source) });
}

/** Loads the kept tag once (at start). Bad or missing data: nothing kept. */
export async function hydrateAttribution() {
  if (useAttributionStore.getState().hydrated) return;
  let kept: KeptTag | null = null;
  try {
    const json = await secureStorage.getLinkTag();
    const parsed = json ? (JSON.parse(json) as KeptTag) : null;
    if (parsed && parsed.tag && typeof parsed.taggedAt === 'string') kept = parsed;
  } catch {
    kept = null;
  }
  // A tag that arrived while loading wins.
  useAttributionStore.setState((s) => ({ kept: s.kept ?? kept, hydrated: true }));
}

async function keep(kept: KeptTag) {
  useAttributionStore.setState({ kept });
  await secureStorage.setLinkTag(JSON.stringify(kept));
}

onSignOut(() => useAttributionStore.setState({ kept: null, entry: 'other' }));

/** The public site path of a mapped app route (/store/x → /x, /product/x/y → /x/y), or null. */
export function sitePathOf(pathname: string): string | null {
  const seg = pathname.split('/').filter(Boolean);
  if (seg[0] === 'store' && seg.length === 2) return `/${seg[1]}`;
  if (seg[0] === 'product' && seg.length === 3) return `/${seg[1]}/${seg[2]}`;
  return null;
}

/** A click id the web page already recorded (`nxc`), so the app doesn't count the click twice. */
const CLICK_ID = /^clk_[a-z0-9]{1,32}$/i;

/**
 * An app path a link opened (after mapIncomingLink). If it carries a tag: keep it now (with the
 * phone's time as the fallback) and post the click; the server's clickId replaces the fallback.
 * Links from the public page's "Open in app" bring the web's click id (`nxc`): kept, not re-posted.
 */
export function rememberLinkTag(path: string): void {
  if (!readFlag('vendorAnalytics')) return;
  const [pathname = '/', ...rest] = path.split('?');
  const query = rest.join('?');
  const tag = parseLinkTag(query);
  const sitePath = sitePathOf(pathname);
  if (!tag || !sitePath) return;
  const taggedAt = new Date().toISOString();
  const webClick = new URLSearchParams(query).get('nxc');
  if (webClick && CLICK_ID.test(webClick)) {
    void keep({ clickId: webClick, tag, taggedAt });
    return;
  }
  void keep({ clickId: null, tag, taggedAt });
  void publicApi
    .recordLinkClick({
      path: sitePath,
      tag,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      anonymousId: anonymousId(),
    })
    .then((r) => {
      const now = useAttributionStore.getState().kept;
      // Only if no newer tagged link arrived meanwhile.
      if (now && now.taggedAt === taggedAt) return keep({ ...now, clickId: r.clickId });
      return undefined;
    })
    .catch((error) => logger.warn('Link click not recorded', error));
}

/** What to send with a cart add or an order (null while `vendorAnalytics` is off). */
export function attributionInput(): AttributionInput | null {
  if (!readFlag('vendorAnalytics')) return null;
  const { kept, entry } = useAttributionStore.getState();
  return {
    clickId: kept?.clickId ?? null,
    tag: kept?.tag ?? null,
    taggedAt: kept?.taggedAt ?? null,
    entry,
  };
}

/** Adds `attribution` to a cart add or order body (unchanged while the flag is off). */
export function withAttribution<T extends { attribution?: AttributionInput | null }>(body: T): T {
  if (body.attribution !== undefined) return body;
  const attribution = attributionInput();
  return attribution ? { ...body, attribution } : body;
}

/** Tests and Dev settings: forget the kept tag. */
export async function resetAttribution() {
  useAttributionStore.setState({ kept: null, entry: 'other' });
  await secureStorage.setLinkTag(null);
}
