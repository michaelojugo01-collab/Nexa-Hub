import { GuestGate } from '@/features/guest/GuestGate';
import { ProfileScreen } from '@/features/profile/ProfileScreen';
import { useAuthStore } from '@/stores/auth-store';

/** Looking around signed out: say what this tab is and offer sign-up (back here after). */
export default function ProfileTab() {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  if (!signedIn) return <GuestGate reason="profile" returnTo="/profile" testID="guest-profile" />;
  return <ProfileScreen />;
}
