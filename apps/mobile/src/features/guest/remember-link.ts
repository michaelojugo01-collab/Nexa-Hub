import { useReturnTo } from '@/features/stores/return-to';
import { needsAccount } from '@/lib/incoming-link';
import { useAuthStore } from '@/stores/auth-store';

/**
 * A link to a page that needs an account, opened while signed out: they land on Welcome, and
 * ReturnToHandler brings them to the page once they are in. While the saved session is still
 * being read we keep it too; ReturnToHandler drops it if they turn out to be signed in (the
 * link opened by itself then).
 */
export function rememberLinkDestination(path: string) {
  const { status, onboarding } = useAuthStore.getState();
  if (status === 'signedIn' && !onboarding) return;
  if (needsAccount(path)) useReturnTo.getState().set(path);
}
