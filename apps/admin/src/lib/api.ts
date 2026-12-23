import { createAdminClient, createApiClient, type FetchLike } from '@nexa/api-contract';

import { config } from './config';
import { withRealModules } from './module-modes';
import { session } from './session';

let fetchImpl: FetchLike | undefined;

const oneServer: FetchLike = (url, init) => (fetchImpl ?? fetch)(url, init);
/** Development with the mock: some parts can be the real API instead (the MOCK badge). */
const send =
  import.meta.env.DEV && config.environment === 'mock' ? withRealModules(oneServer) : oneServer;

/** Tests swap the network for the in-process mock (same handlers as the mock server). */
export function setAdminFetch(f: FetchLike | undefined) {
  fetchImpl = f;
}

/**
 * The only way the panel talks to the server. The server checks the role on every call;
 * a 401 (SESSION_EXPIRED / TWO_STEP_REQUIRED) ends the session and sends you to sign-in.
 */
export const adminApi = createAdminClient({
  baseUrl: config.apiUrl,
  fetch: send,
  getToken: () => session.token,
  onSessionEnded: () => session.end('expired'),
});

/** The few public reads the panel needs (the store categories). Never sends the admin's token. */
export const publicApi = createApiClient({
  baseUrl: config.apiUrl,
  fetch: send,
});
