import { appStoreUrl, playStoreUrl, site, siteUrl } from '@nexa/config/site';

import type { LinkTag } from '@nexa/api-contract';

import { withTag } from './link-clicks';
import type { Platform } from './platform';
import { withRef } from './ref-code';

/**
 * Where "Open in app" and "Get the app" go. `path` is the page's own path, e.g.
 * "/adaezeprints/ankara-print-pattern-pack-40-designs" — the app maps the same paths.
 */

/** nexahub://adaezeprints/… — opens the app if installed (iOS: tried first, then App Store). */
export function appSchemeUrl(path: string) {
  return `${site.scheme}://${path.replace(/^\//, '')}`;
}

/**
 * Android: opens the https link in the app (App Links) when installed; otherwise Chrome
 * goes to the Play Store listing, carrying the ref code as the install referrer.
 */
export function androidIntentUrl(path: string, ref: string | null, tag: Tagging = NO_TAG) {
  const fallback = encodeURIComponent(playStoreUrl(ref));
  return (
    `intent://${site.domain}${withTag(withRef(path, ref), tag.tag, tag.clickId)}` +
    `#Intent;scheme=https;package=${site.android.package};S.browser_fallback_url=${fallback};end`
  );
}

export function storeListingUrl(platform: Platform, ref: string | null) {
  return platform === 'ios' ? appStoreUrl : playStoreUrl(ref);
}

/** R6: the link tag this page was opened with and its web click id (both may be null). */
export type Tagging = { tag: LinkTag | null; clickId: string | null };
const NO_TAG: Tagging = { tag: null, clickId: null };

/**
 * The href "Open in app" starts with on each platform (iOS adds a timed fallback in JS).
 * R6: a tagged page passes its tag and click id on, so the order keeps its source.
 */
export function openInAppHref(
  platform: Platform,
  path: string,
  ref: string | null,
  tag: Tagging = NO_TAG,
) {
  if (platform === 'android') return androidIntentUrl(path, ref, tag);
  if (platform === 'ios') return appSchemeUrl(withTag(withRef(path, ref), tag.tag, tag.clickId));
  return `${siteUrl}${withRef(path, ref)}`;
}

/** How long iOS waits for the app to open before going to the App Store. */
export const IOS_FALLBACK_MS = 1500;
