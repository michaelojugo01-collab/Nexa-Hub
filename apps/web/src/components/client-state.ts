'use client';

import { useMemo, useSyncExternalStore } from 'react';

import type { Tagging } from '@/lib/app-links';
import { currentClickId, pageTag, subscribeClickId } from '@/lib/link-clicks';

import { detectPlatform, type Platform } from '@/lib/platform';
import { parseRefCode } from '@/lib/ref-code';

/*
 * Browser-only facts, read after hydration. Pages are cached HTML (the same for everyone), so
 * the platform and ?ref= code are read here instead of on the server.
 */

const noop = () => () => {};

export function usePlatform(): Platform {
  return useSyncExternalStore(
    noop,
    () => detectPlatform(navigator.userAgent, navigator.maxTouchPoints),
    () => 'other',
  );
}

export function useRefCode(): string | null {
  return useSyncExternalStore(
    noop,
    () => parseRefCode(window.location.search),
    () => null,
  );
}

/** R6: the link tag in this page's address and the web click id once posted (else nulls). */
export function useTagging(): Tagging {
  const search = useSyncExternalStore(
    noop,
    () => window.location.search,
    () => '',
  );
  const clickId = useSyncExternalStore(subscribeClickId, currentClickId, () => null);
  return useMemo(() => ({ tag: pageTag(search), clickId }), [search, clickId]);
}
