'use client';

import { useEffect } from 'react';

import { flushWebEvents, track, type PageType } from '@/lib/analytics';
import { pageTag, recordWebClick } from '@/lib/link-clicks';
import { parseRefCode } from '@/lib/ref-code';

/** page_view, sent from the browser because cached pages don't run server code per visit. */
export function PageView({
  type,
  path,
  storeId = null,
  productId = null,
}: {
  type: PageType;
  path: string;
  storeId?: string | null;
  productId?: string | null;
}) {
  useEffect(() => {
    track('page_view', {
      type,
      // The 404 page doesn't know its own URL on the server.
      path: type === 'not_found' ? window.location.pathname : path,
      ref: parseRefCode(window.location.search),
      storeId,
      productId,
    });
    // R6: a store or product page opened from a tagged link records one click.
    const tag = type === 'store' || type === 'product' ? pageTag(window.location.search) : null;
    if (tag) void recordWebClick(path, tag);
    // F11: send before the visitor leaves (most taps go on to the app or away).
    const leave = () => flushWebEvents();
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [type, path, storeId, productId]);
  return null;
}
