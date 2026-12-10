import type { QueryClient } from '@tanstack/react-query';

import { adminApi } from './api';
import { queryKeys } from './query-keys';
import { session, type EndReason } from './session';

/** Ends the session here and on the server (best effort), and forgets every admin query. */
export async function signOut(queryClient: QueryClient, reason: EndReason = 'signed_out') {
  const token = session.token;
  session.end(reason);
  queryClient.removeQueries({ queryKey: queryKeys.all });
  if (token) await adminApi.signOut(token).catch(() => undefined);
}
