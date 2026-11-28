import { useEffect } from 'react';

import { onSignOut } from '@/lib/auth/sign-out';

import { clearDownloads, loadDownloads } from './downloads';
import { clearProgress, watchProgressSync } from './progress';
import { forgetContentAccess } from './use-content-access';

// Signing out removes downloaded files, the progress queue and any signed URL in memory, so
// the next person on this phone sees none of it.
onSignOut(() => {
  clearDownloads();
  clearProgress();
  forgetContentAccess();
});

/**
 * Mounted once while signed in: loads the downloads list and sends queued reading/playback
 * progress now and whenever the phone comes back online.
 */
export function LibrarySync() {
  useEffect(() => {
    loadDownloads();
    return watchProgressSync();
  }, []);
  return null;
}
