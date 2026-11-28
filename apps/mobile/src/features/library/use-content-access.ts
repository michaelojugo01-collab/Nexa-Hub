import { isApiError, LibraryErrorCode, type ContentAccess } from '@nexa/api-contract';
import { useQuery, type Query } from '@tanstack/react-query';
import { useEffect } from 'react';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { logger } from '@/lib/logger';

/**
 * GET /v1/library/{id}/access — asked on every open; the app never decides access.
 *
 * - Kept only while the signed URL works: stale 30 s before `expiresAt`, refreshed quietly at
 *   about 80% of its life while the screen is open, and dropped from memory soon after the
 *   screen closes. Never written to disk or logged.
 * - LINK access is never cached at all (`gcTime: 0`) and never prefetched.
 * - WATERMARK_PENDING is retried every 0.3 s for up to 30 s ("Preparing your copy").
 */

const EARLY_MS = 30_000;
const PENDING_RETRIES = 100;
const PENDING_DELAY_MS = 300;

function msLeft(access: ContentAccess | undefined) {
  return access?.expiresAt ? Date.parse(access.expiresAt) - Date.now() : 0;
}

/** When to refresh: at ~80% of the URL's life (and at least 10 s before it ends). */
function refreshIn(query: Query<ContentAccess, Error, ContentAccess, readonly unknown[]>) {
  const data = query.state.data;
  if (!data?.expiresAt) return false as const;
  const life = Date.parse(data.expiresAt) - query.state.dataUpdatedAt;
  const at = query.state.dataUpdatedAt + Math.min(life * 0.8, life - 10_000);
  return Math.max(1_000, at - Date.now());
}

export function isWatermarkPending(error: unknown) {
  return isApiError(error) && error.code === LibraryErrorCode.WATERMARK_PENDING;
}

export function accessQueryOptions(entitlementId: string) {
  return {
    queryKey: queryKeys.libraryAccess(entitlementId),
    queryFn: async () => {
      const access = await api.getLibraryAccess(entitlementId);
      logger.info(`[library] access ${access.contentKind} for ${entitlementId}`);
      return access;
    },
    staleTime: (query: Query<ContentAccess, Error, ContentAccess, readonly unknown[]>) =>
      Math.max(0, msLeft(query.state.data) - EARLY_MS),
    retry: (count: number, error: Error) =>
      isWatermarkPending(error)
        ? count < PENDING_RETRIES
        : count < 2 && isApiError(error) && error.isRetryable,
    retryDelay: (count: number, error: Error) =>
      isWatermarkPending(error) ? PENDING_DELAY_MS : Math.min(1_000 * 2 ** count, 4_000),
  };
}

/** Access for one item. `link` items: pass `isLink` so nothing is kept after use. */
export function useContentAccess(
  entitlementId: string,
  { enabled = true, isLink = false }: { enabled?: boolean; isLink?: boolean } = {},
) {
  const query = useQuery({
    ...accessQueryOptions(entitlementId),
    enabled,
    gcTime: isLink ? 0 : 60_000,
    refetchInterval: isLink ? false : refreshIn,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: !isLink,
  });
  // A fetch this screen joined (e.g. a prefetch) may have given up while the copy was still
  // being stamped: keep asking.
  const pendingError = enabled && query.isError && isWatermarkPending(query.error);
  const { refetch } = query;
  useEffect(() => {
    if (!pendingError) return;
    const timer = setTimeout(() => void refetch(), PENDING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pendingError, refetch]);
  return query;
}

/** Fresh access now (after SIGNED_URL_EXPIRED mid-play or mid-read). */
export async function refreshContentAccess(entitlementId: string) {
  logger.info(`[library] access refreshed for ${entitlementId}`);
  return queryClient.fetchQuery({ ...accessQueryOptions(entitlementId), staleTime: 0 });
}

/** Warm the access for the first few items so opening them is instant (never LINK items). */
export function prefetchContentAccess(entitlementId: string) {
  return queryClient.prefetchQuery(accessQueryOptions(entitlementId)).catch(() => undefined);
}

/** Drop a signed URL from memory (reader/player closed, signed out). */
export function forgetContentAccess(entitlementId?: string) {
  queryClient.removeQueries({
    queryKey: entitlementId ? queryKeys.libraryAccess(entitlementId) : queryKeys.libraryAccessAll,
  });
}
