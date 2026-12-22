import { parseLinkTag, tagLink, type LinkTag } from '@nexa/api-contract';

import { anonymousId } from './analytics';

/**
 * R6 tagged links on the public pages (docs/decisions.md 2026-12-21 R6). A store or product
 * page opened from a tagged link (utm_* / nxl) posts one click (POST /v1/links/clicks,
 * platform "web") and "Open in app" carries the tag and the click's id (`nxc`) into the app,
 * so the app keeps it for the order without counting the click twice. Clicks are estimated;
 * the server applies the attribution rule. Never personal data: the path, the tag and the
 * same random id as the events.
 */

const mode = process.env.NEXT_PUBLIC_ANALYTICS ?? 'mock';
const endpoint = process.env.NEXT_PUBLIC_API_URL
  ? `${process.env.NEXT_PUBLIC_API_URL}/v1/links/clicks`
  : null;

let clickId: string | null = null;
const listeners = new Set<() => void>();

export function subscribeClickId(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function currentClickId() {
  return clickId;
}

function setClickId(id: string | null) {
  clickId = id;
  listeners.forEach((l) => l());
}

/** The tag in this page's address, or null. */
export function pageTag(search: string): LinkTag | null {
  return parseLinkTag(search);
}

/** Posts the page's click once (mock mode logs it). Returns the click id, or null. */
export async function recordWebClick(path: string, tag: LinkTag): Promise<string | null> {
  try {
    if (mode !== 'live' || !endpoint) {
      if (mode === 'mock') console.info('[link-click]', path, tag);
      return null;
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, tag, platform: 'web', anonymousId: anonymousId() }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { clickId?: unknown };
    const id = typeof body.clickId === 'string' ? body.clickId : null;
    setClickId(id);
    return id;
  } catch {
    // Attribution must never break the page.
    return null;
  }
}

/** Adds the tag (and the web click id, once known) to a path "Open in app" opens. */
export function withTag(path: string, tag: LinkTag | null, click: string | null) {
  if (!tag) return path;
  const tagged = tagLink(path, tag);
  return click ? `${tagged}&nxc=${encodeURIComponent(click)}` : tagged;
}

/** Tests only. */
export function resetWebClick() {
  setClickId(null);
}
