import { useCallback, useEffect, useRef, useState } from 'react';

import { isOfflineError } from '@/lib/api/error-message';
import { logger } from '@/lib/logger';
import { useOnline } from '@/lib/use-online';

import { isSignedUrlUsable, resolveSignedUrl } from './content';
import { downloadedFile } from './downloads';
import { refreshContentAccess, useContentAccess } from './use-content-access';

/**
 * The stream behind a player, renewed without a visible break.
 *
 * The access query already refreshes the signed URL quietly at ~80% of its life. The player
 * keeps using the URL it loaded until that one stops working (a real stream's next segment is
 * refused; in mock mode the gateway is asked every few seconds, standing in for segment
 * requests). Then `renew()` swaps in the fresh URL and says whether the player must reload
 * it (it carries on from the same position) or can simply continue.
 */
export function useSignedSource(entitlementId: string) {
  const online = useOnline();
  // A downloaded copy plays from the phone: after the server says yes, or when offline.
  const [downloaded] = useState(() => downloadedFile(entitlementId));
  const access = useContentAccess(entitlementId, { enabled: online || !downloaded });
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const loaded = useRef<{ url: string; expiresAt: string | null } | null>(null);
  const renewing = useRef(false);
  const unreachable = !online || (access.isError && isOfflineError(access.error));

  const localUri = downloaded && (access.data || unreachable) ? downloaded.uri : null;

  useEffect(() => {
    if (loaded.current || localUri) return;
    const data = access.data;
    if (!data?.url) return;
    resolveSignedUrl(data.url)
      .then((local) => {
        loaded.current = { url: data.url!, expiresAt: data.expiresAt };
        setUri(local);
      })
      .catch(setError);
  }, [access.data, localUri]);

  /** Returns the URI to reload, or null when playback can continue as it is. */
  const renew = useCallback(
    async (force = false): Promise<string | null> => {
      const current = loaded.current;
      if (!current || localUri || renewing.current) return null;
      if (!force && (await isSignedUrlUsable(current.url, current.expiresAt))) return null;
      renewing.current = true;
      try {
        const cached = access.data;
        const fresh =
          cached?.url &&
          cached.url !== current.url &&
          (await isSignedUrlUsable(cached.url, cached.expiresAt))
            ? cached
            : await refreshContentAccess(entitlementId);
        const next = await resolveSignedUrl(fresh.url!);
        loaded.current = { url: fresh.url!, expiresAt: fresh.expiresAt };
        logger.info(`[library] stream URL renewed for ${entitlementId}`);
        if (next === uri) return null; // same bytes (mock sample): nothing to reload
        setUri(next);
        return next;
      } catch (e) {
        setError(e);
        return null;
      } finally {
        renewing.current = false;
      }
    },
    [access.data, entitlementId, uri, localUri],
  );

  const shown = localUri ?? uri;
  return {
    access,
    uri: shown,
    error: shown ? null : error,
    renew,
    offlineCopy: !!localUri && unreachable,
  };
}
