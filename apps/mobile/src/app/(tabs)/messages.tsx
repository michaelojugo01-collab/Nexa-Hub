import { GuestGate } from '@/features/guest/GuestGate';
import { MessagesScreen } from '@/features/chat/MessagesScreen';
import { useAuthStore } from '@/stores/auth-store';

/** Looking around signed out: say what this tab is and offer sign-up (back here after). */
export default function MessagesTab() {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  if (!signedIn)
    return <GuestGate reason="messages" returnTo="/messages" testID="guest-messages" />;
  return <MessagesScreen />;
}
