import { queryClient } from '@/lib/api/query-client';
import { useAuthStore, type SignOutReason } from '@/stores/auth-store';

/** Things features keep on the phone for the signed-in user (e.g. library downloads). */
const cleanups: (() => void)[] = [];

/** Registers something to delete on sign-out. Call at module load. */
export function onSignOut(cleanup: () => void) {
  cleanups.push(cleanup);
}

/** Clears every trace of the session on this device: memory, secure storage, query cache. */
export async function signOutLocally(reason: SignOutReason | null) {
  await queryClient.cancelQueries();
  queryClient.clear();
  for (const cleanup of cleanups) {
    try {
      cleanup();
    } catch {
      // keep signing out
    }
  }
  await useAuthStore.getState().clear(reason);
}
