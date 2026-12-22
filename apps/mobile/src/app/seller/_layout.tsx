import { Stack, useSegments } from 'expo-router';

import { isSeller } from '@/features/profile/is-seller';
import { SellerOnly } from '@/features/profile/SellerOnly';
import { usePayAccess } from '@/features/earnings/use-earnings';
import { useAuthStore } from '@/stores/auth-store';
import { useStackOptions } from '@/theme/stack-options';

/** Screens a new seller opens before the server lists them as a seller. */
const OPEN_TO_ALL = new Set(['launch', 'setup', 'published']);

/** Getting paid (R8): also for buyers with referral or ambassador pay. The server decides. */
const PAY_SCREENS = new Set([
  'earnings',
  'payout-history',
  'payout-help',
  'bank-account',
  'verification',
  'statement',
]);

export default function SellerLayout() {
  const options = useStackOptions();
  const segments = useSegments() as string[];
  const seller = isSeller(useAuthStore((s) => s.user));
  const screen = segments[1] ?? '';
  const payScreen = PAY_SCREENS.has(screen);
  const payAccess = usePayAccess(payScreen);
  // While the server hasn't answered, the screen itself shows loading or offline.
  const allowed = seller || OPEN_TO_ALL.has(screen) || (payScreen && payAccess !== 'no');
  if (!allowed) return <SellerOnly />;
  return (
    <Stack screenOptions={{ ...options, headerShown: true, headerBackTitle: 'Back' }}>
      <Stack.Screen name="launch" options={{ headerShown: false }} />
      <Stack.Screen name="setup" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="published" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="edit" options={{ title: 'Edit store' }} />
      <Stack.Screen name="earnings/index" options={{ headerShown: false }} />
      <Stack.Screen name="earnings/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="bank-account" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="payout-history/index" options={{ headerShown: false }} />
      <Stack.Screen name="payout-history/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="payout-help" options={{ headerShown: false }} />
      <Stack.Screen name="verification/index" options={{ headerShown: false }} />
      <Stack.Screen name="verification/tier1" options={{ headerShown: false }} />
      <Stack.Screen name="verification/documents" options={{ headerShown: false }} />
      <Stack.Screen name="statement" options={{ headerShown: false }} />
      <Stack.Screen name="requests" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/index" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/[section]" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/metric/[key]" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/product/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="products/new" options={{ title: 'Add product' }} />
      <Stack.Screen name="products/[id]/index" options={{ headerShown: false }} />
      <Stack.Screen
        name="products/[id]/published"
        options={{ headerShown: false, gestureEnabled: false }}
      />
    </Stack>
  );
}
