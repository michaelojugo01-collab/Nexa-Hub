import type { LegalAcceptanceItem } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';
import { appVersion } from '@/features/legal/use-legal';

import { applyMe } from './use-me';

/**
 * POST /v1/me/seller with the seller documents the user ticked (F13: the versions shown).
 * The app never adds the role itself: it shows the user the server returns, in the store and
 * the query cache, so every screen updates without re-login.
 */
export function useBecomeSeller() {
  return useMutation({
    mutationFn: (acceptances: LegalAcceptanceItem[]) =>
      api.becomeSeller({ acceptances, appVersion: appVersion() }),
    onSuccess: (me) => {
      applyMe(me);
      void queryClient.invalidateQueries({ queryKey: queryKeys.legal });
      toast.show('You’re now a seller. Set up your store next.', 'success');
    },
    onError: (error) => {
      // A newer version was published meanwhile: the sheet shows it (fresh documents).
      if (errorCode(error) === 'ACCEPTANCE_REQUIRED') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.legalDocuments });
      }
      toast.show(
        isOfflineError(error)
          ? 'You’re offline. Try again when you’re connected.'
          : errorMessage(error),
        'error',
      );
    },
  });
}
