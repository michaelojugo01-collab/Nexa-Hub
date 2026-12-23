import { site } from '@nexa/config/site';

/**
 * Public store links. The domain (a PLACEHOLDER until decided) lives in
 * packages/config/site.ts, shared with the web and the Expo config.
 */
export const STORE_LINK_DOMAIN = site.domain;

/** https://nexahub.app/adaezeprints — what sellers share. */
export function storeUrl(slug: string) {
  return `https://${STORE_LINK_DOMAIN}/${slug}`;
}

/** nexahub.app/adaezeprints — for display. */
export function storeLinkLabel(slug: string) {
  return `${STORE_LINK_DOMAIN}/${slug}`;
}
