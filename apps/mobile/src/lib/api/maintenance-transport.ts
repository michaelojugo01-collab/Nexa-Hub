import type { FetchLike } from '@nexa/api-contract';

import { queryClient } from './query-client';
import { queryKeys } from './query-keys';

const ASK_AT_MOST_EVERY_MS = 10_000;

/**
 * Any request can meet a 503 MAINTENANCE first: then the app status is asked at once, so the page
 * that explains it shows instead of errors all over the app.
 */
export function noticeMaintenance(send: FetchLike): FetchLike {
  return async (url, init) => {
    const response = await send(url, init);
    if (response.status === 503) {
      const body = (await response
        .clone()
        .json()
        .catch(() => null)) as { code?: string } | null;
      const asked = queryClient.getQueryState(queryKeys.appStatus)?.dataUpdatedAt ?? 0;
      if (body?.code === 'MAINTENANCE' && Date.now() - asked > ASK_AT_MOST_EVERY_MS) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.appStatus });
      }
    }
    return response;
  };
}
