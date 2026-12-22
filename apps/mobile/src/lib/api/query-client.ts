import { isApiError } from '@nexa/api-contract';
import { QueryClient, focusManager, onlineManager } from '@tanstack/react-query';
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';
import { AppState, Platform } from 'react-native';

const MAX_RETRIES = 2;

const worthRefreshing = (query: { state: { data: unknown } }) =>
  onlineManager.isOnline() || query.state.data === undefined;

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        // Offline, a request must fail (the client refuses it at once), not wait: a paused query
        // looks like loading for ever. It is asked again when the phone is back online.
        networkMode: 'always',
        refetchOnReconnect: true,
        // Saved data stays as it is while offline: a refresh could only fail and hide it.
        refetchOnMount: worthRefreshing,
        refetchOnWindowFocus: worthRefreshing,
        // Retry only failures that can succeed later (network, timeout, 5xx, 429), never offline.
        retry: (failureCount, error) =>
          failureCount < MAX_RETRIES &&
          onlineManager.isOnline() &&
          (!isApiError(error) || error.isRetryable),
      },
      // A tap made offline is refused. Paused mutations would send themselves later, when the
      // person has moved on. Only the chat outbox and the uploads queue wait and retry.
      mutations: { networkMode: 'always' },
    },
  });
}

/** The app's single QueryClient (cleared on sign-out). */
export const queryClient = createQueryClient();

const isUp = (state: NetworkState) =>
  state.isConnected !== false && state.isInternetReachable !== false;

let wired = false;

/** Connects TanStack Query to the device's network and app-foreground state. Call once. */
export function wireQueryManagers() {
  if (wired) return;
  wired = true;

  onlineManager.setEventListener((setOnline) => {
    const sub = addNetworkStateListener((state) => setOnline(isUp(state)));
    // The listener only reports changes: ask once, for an app that starts offline.
    void getNetworkStateAsync()
      .then((state) => setOnline(isUp(state)))
      .catch(() => undefined);
    return () => sub.remove();
  });

  if (Platform.OS !== 'web') {
    focusManager.setEventListener((setFocused) => {
      const sub = AppState.addEventListener('change', (status) => setFocused(status === 'active'));
      return () => sub.remove();
    });
  }
}
