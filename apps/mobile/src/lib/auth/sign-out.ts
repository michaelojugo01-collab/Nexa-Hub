import { queryClient } from '@/lib/api/query-client';
import { deleteLocalFiles } from './local-files';
import { useAuthStore, type SignOutReason } from '@/stores/auth-store';

/** Things features keep on the phone for the signed-in user (e.g. library downloads). */
const cleanups: (() => void)[] = [];

/** Registers something to delete on sign-out. Call at module load. */
export function onSignOut(cleanup: () => void) {
  cleanups.push(cleanup);
}

/** Server calls that need the session, run before it ends (e.g. remove the push device). */
const beforeHooks: (() => Promise<void>)[] = [];

/** Registers an async step to run while the user is still signed in. At most 3 s each. */
export function onBeforeSignOut(hook: () => Promise<void>) {
  beforeHooks.push(hook);
}

/** Runs the before-sign-out steps (safe to call twice: each step is a no-op the second time). */
export async function runBeforeSignOut() {
  await Promise.all(
    beforeHooks.map((hook) =>
      Promise.race([
        hook().catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]),
    ),
  );
}

/** Clears every trace of the session on this device: memory, secure storage, query cache. */
export async function signOutLocally(reason: SignOutReason | null) {
  await runBeforeSignOut();
  await queryClient.cancelQueries();
  queryClient.clear();
  for (const cleanup of cleanups) {
    try {
      cleanup();
    } catch {
      // keep signing out
    }
  }
  deleteLocalFiles();
  await useAuthStore.getState().clear(reason);
}
