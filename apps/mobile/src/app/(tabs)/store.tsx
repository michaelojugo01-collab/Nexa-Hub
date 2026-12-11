import { GuestGate } from '@/features/guest/GuestGate';
import { StoreTabScreen } from '@/features/profile/StoreTabScreen';
import { useAuthStore } from '@/stores/auth-store';

/** Looking around signed out: say what this tab is and offer sign-up (back here after). */
export default function StoreTab() {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  if (!signedIn) return <GuestGate reason="sell" returnTo="/store" testID="guest-store" />;
  return <StoreTabScreen />;
}
