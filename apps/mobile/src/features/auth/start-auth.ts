import { router } from 'expo-router';

import { useSignInStore } from '@/stores/sign-in-store';

/** Opens the phone screen for a new account or a sign-in (Welcome, guest prompts, Home). */
export function startAuth(intent: 'signup' | 'signin') {
  const s = useSignInStore.getState();
  s.reset();
  s.setIntent(intent);
  router.push('/phone');
}
