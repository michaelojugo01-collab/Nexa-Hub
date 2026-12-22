import type { FetchLike } from '@nexa/api-contract';
import { onlineManager } from '@tanstack/react-query';

/**
 * Refuses every request at once while the phone is offline. The API client turns this into a
 * NETWORK_ERROR, so screens show their offline state and a tap says it wasn't sent, instead of
 * waiting for a timeout.
 */
export function refuseOffline(send: FetchLike): FetchLike {
  return (url, init) =>
    onlineManager.isOnline() ? send(url, init) : Promise.reject(new Error('The phone is offline'));
}
