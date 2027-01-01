import { useMutation } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { openExternal } from '@/lib/open-external';

/**
 * Opens an online event for the person holding this ticket. The link goes straight from the
 * server's answer to the phone's browser: it is never shown, kept, shared or put in a cache
 * (`no-event-maths.test.ts` checks that no other guest screen knows it).
 */
export function useJoinEvent(ticketId: string) {
  return useMutation({
    mutationFn: async () => {
      await openExternal((await api.joinOnlineEvent(ticketId)).joinUrl);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.myTicket(ticketId) }),
  });
}
