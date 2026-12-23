import type { AuthSession } from '@nexa/api-contract';
import { isApiError } from '@nexa/api-contract';

import { api, publicApi } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { flushEvents } from '@/lib/events/queue';
import { useAuthStore } from '@/stores/auth-store';
import { useLockStore } from '@/stores/lock-store';

import { secureStorage } from './secure-storage';
import { runBeforeSignOut, signOutLocally } from './sign-out';

/**
 * Runs once at launch. Signed-in users with a cached profile see the app immediately
 * (works offline); /v1/me then refreshes in the background.
 */
export async function restoreSession() {
  const store = useAuthStore.getState();
  const stored = await secureStorage.loadSession();
  const localAvatarUri = await secureStorage.getLocalAvatarUri();
  if (!stored) {
    store.setSignedOut();
    return;
  }
  const { user, ...tokens } = stored;
  // Before any screen can show: whether the app opens locked.
  await useLockStore.getState().load();

  if (user) {
    store.restore({ tokens, user });
    useAuthStore.setState({ localAvatarUri });
    // The saved profile is enough to start with; a server in trouble is not a crash.
    void refreshMe().catch(() => undefined);
    return;
  }

  // No cached profile: we must ask the server before choosing a screen.
  useAuthStore.setState({
    accessToken: tokens.accessToken || null,
    refreshToken: tokens.refreshToken,
  });
  try {
    const me = await api.getMe();
    store.restore({
      tokens: { ...tokens, accessToken: useAuthStore.getState().accessToken ?? '' },
      user: me,
    });
    useAuthStore.setState({ localAvatarUri });
    queryClient.setQueryData(queryKeys.me, me);
    void secureStorage.saveUser(me);
  } catch {
    // Refused → already signed out by the client. Offline with no cached profile → start over.
    if (useAuthStore.getState().status === 'restoring') await signOutLocally(null);
  }
}

/** Re-reads /v1/me and stores exactly what the server says. */
export async function refreshMe() {
  try {
    const me = await api.getMe();
    useAuthStore.getState().setUser(me);
    queryClient.setQueryData(queryKeys.me, me);
    return me;
  } catch (error) {
    if (isApiError(error) && !error.isNetworkError && error.status !== 401) throw error;
    return null;
  }
}

export async function startSession(session: AuthSession) {
  queryClient.clear();
  await useAuthStore.getState().startSession(session);
  queryClient.setQueryData(queryKeys.me, session.user);
}

/** Tells the server, then clears everything locally even if the server can't be reached. */
export async function logout() {
  const refreshToken = useAuthStore.getState().refreshToken;
  await runBeforeSignOut(); // e.g. remove this phone's push device, while still signed in
  // What this person did is sent as them, or dropped: never sent as the next person.
  await Promise.race([flushEvents(), new Promise((resolve) => setTimeout(resolve, 3000))]);
  if (refreshToken) await publicApi.logout({ refreshToken }).catch(() => undefined);
  await signOutLocally('logout');
}
