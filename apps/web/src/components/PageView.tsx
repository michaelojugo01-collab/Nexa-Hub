'use client';

import { useEffect } from 'react';

import { flushWebEvents, track, type PageType } from '@/lib/analytics';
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
    // F11: send before the visitor leaves (most taps go on to the app or away).
    const leave = () => flushWebEvents();
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [type, path, storeId, productId]);
  return null;
}
