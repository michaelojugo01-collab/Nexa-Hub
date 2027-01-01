import type { TrackedEvent } from '@nexa/api-contract';

import { webPlatformOf } from './web-source';

/**
 * Drop-off measurement for the public pages (spec F3: "measure it from week one") and, since
 * F11, behaviour events for seller analytics (POST /v1/events). Mock mode logs to the console
 * and keeps the events in memory; live mode (NEXT_PUBLIC_ANALYTICS=live) sends them with
 * sendBeacon to NEXT_PUBLIC_API_URL. Never personal data: ids, sources and paths only.
 */
export type PageType =
  | 'store'
  | 'product'
  | 'bundle'
  | 'collection'
  | 'event'
  | 'ticket_transfer'
  | 'profile'
  | 'home'
  | 'not_found';

export type AnalyticsEvent =
  | {
      event: 'page_view';
      props: {
        type: PageType;
        path: string;
        ref: string | null;
        storeId?: string | null;
        productId?: string | null;
      };
    }
  | { event: 'open_in_app_click'; props: { platform: string; path: string; ref: string | null } }
  | { event: 'get_app_click'; props: { platform: string; path: string; ref: string | null } }
  | { event: 'ref_code_copied'; props: { ref: string; path: string } };

type Sender = (event: string, props: Record<string, unknown>) => void;

const mode = process.env.NEXT_PUBLIC_ANALYTICS ?? 'mock';
const endpoint = process.env.NEXT_PUBLIC_API_URL
  ? `${process.env.NEXT_PUBLIC_API_URL}/v1/events`
  : null;

let send: Sender = (event, props) => {
  if (mode === 'mock') console.info('[analytics]', event, props);
};

/** Behaviour events waiting to be sent (mock mode keeps them for tests). */
const pending: TrackedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

export function anonymousId() {
  try {
    const saved = window.localStorage.getItem('nexa.anon');
    if (saved) return saved;
    const id = `anon_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem('nexa.anon', id);
    return id;
  } catch {
    return 'anon_unknown';
  }
}

function toBehaviour(event: string, p: Record<string, unknown>): TrackedEvent | null {
  if (typeof window === 'undefined') return null;
  const base = {
    at: new Date().toISOString(),
    anonymousId: anonymousId(),
    platform: 'web' as const,
    source: p.ref ? ('ref_code' as const) : ('web_link' as const),
    webPlatform: webPlatformOf(window.location.search, document.referrer),
    refCode: typeof p.ref === 'string' ? p.ref : null,
  };
  if (event === 'page_view' && (p.type === 'store' || p.type === 'product')) {
    return {
      ...base,
      type: p.type === 'store' ? 'store_view' : 'product_view',
      storeId: (p.storeId as string | null | undefined) ?? null,
      productId: (p.productId as string | null | undefined) ?? null,
    };
  }
  if (event === 'open_in_app_click') {
    return { ...base, type: 'open_in_app', props: { path: String(p.path) } };
  }
  return null;
}

/** Sends what is waiting in one beacon (works while the page is closing). */
export function flushWebEvents() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (mode !== 'live' || !endpoint || !pending.length) return;
  const batch = pending.splice(0, 50);
  const body = JSON.stringify({ events: batch });
  try {
    if (!navigator.sendBeacon?.(endpoint, new Blob([body], { type: 'application/json' }))) {
      void fetch(endpoint, {
        method: 'POST',
        body,
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  } catch {
    // Analytics must never break the page.
  }
}

export function pendingWebEvents() {
  return pending.slice();
}

export function track<K extends AnalyticsEvent['event']>(
  event: K,
  props: Extract<AnalyticsEvent, { event: K }>['props'],
) {
  try {
    const behaviour = toBehaviour(event, props as Record<string, unknown>);
    if (behaviour) {
      pending.push(behaviour);
      timer ??= setTimeout(flushWebEvents, 2000);
    }
  } catch {
    // Analytics must never break the page.
  }
  try {
    send(event, props);
  } catch {
    // A failing logger must not lose the event either.
  }
}

/** Tests and a future PostHog adapter replace the sender. */
export function setAnalyticsSender(sender: Sender) {
  send = sender;
}
