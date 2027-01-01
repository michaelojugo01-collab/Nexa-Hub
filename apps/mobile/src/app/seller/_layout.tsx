import { Stack, useSegments } from 'expo-router';

import { isSeller } from '@/features/profile/is-seller';
import { SellerOnly } from '@/features/profile/SellerOnly';
import { usePayAccess } from '@/features/earnings/use-earnings';
import { useFeatureFlag } from '@/lib/flags';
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

/**
 * R14: a brand runs campaigns without a store, and may have to verify its contact. The server
 * decides whether this person may do either; these screens show its answer.
 */
const BRAND_SCREENS = new Set(['campaigns', 'verification']);

/** R15: a campus group or a brand hosts events without a store. The server decides who may. */
const ORGANISER_SCREENS = new Set(['events', 'verification']);

export default function SellerLayout() {
  const options = useStackOptions();
  const segments = useSegments() as string[];
  const seller = isSeller(useAuthStore((s) => s.user));
  const screen = segments[1] ?? '';
  const payScreen = PAY_SCREENS.has(screen);
  const payAccess = usePayAccess(payScreen);
  // While the server hasn't answered, the screen itself shows loading or offline.
  const brands = [useFeatureFlag('campaigns'), useFeatureFlag('brandAccounts')].every(Boolean);
  const events = useFeatureFlag('events');
  const allowed =
    seller ||
    (events && ORGANISER_SCREENS.has(screen)) ||
    (brands && BRAND_SCREENS.has(screen)) ||
    OPEN_TO_ALL.has(screen) ||
    (payScreen && payAccess !== 'no');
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
      <Stack.Screen name="earner/index" options={{ headerShown: false }} />
      <Stack.Screen name="earner/card" options={{ headerShown: false }} />
      <Stack.Screen name="campaigns/index" options={{ headerShown: false }} />
      <Stack.Screen name="campaigns/new" options={{ headerShown: false }} />
      <Stack.Screen name="campaigns/[id]/index" options={{ headerShown: false }} />
      <Stack.Screen name="campaigns/[id]/edit" options={{ headerShown: false }} />
      <Stack.Screen name="campaigns/[id]/pay" options={{ headerShown: false }} />
      <Stack.Screen name="campaigns/[id]/review" options={{ headerShown: false }} />
      <Stack.Screen name="campaigns/[id]/statement" options={{ headerShown: false }} />
      <Stack.Screen name="events/index" options={{ headerShown: false }} />
      <Stack.Screen name="events/new" options={{ headerShown: false }} />
      <Stack.Screen name="events/groups" options={{ headerShown: false }} />
      <Stack.Screen name="events/[id]/index" options={{ headerShown: false }} />
      <Stack.Screen name="events/[id]/edit" options={{ headerShown: false }} />
      <Stack.Screen name="events/[id]/promo-codes" options={{ headerShown: false }} />
      <Stack.Screen name="events/[id]/details" options={{ headerShown: false }} />
      <Stack.Screen name="events/[id]/date" options={{ headerShown: false }} />
      <Stack.Screen name="events/[id]/cancel" options={{ headerShown: false }} />
      <Stack.Screen name="events/[id]/money" options={{ headerShown: false }} />
      <Stack.Screen name="events/[id]/guests" options={{ headerShown: false }} />
      <Stack.Screen name="events/[id]/messages" options={{ headerShown: false }} />
      <Stack.Screen name="events/[id]/helpers" options={{ headerShown: false }} />
      <Stack.Screen name="challenges/index" options={{ headerShown: false }} />
      <Stack.Screen name="challenges/[id]/index" options={{ headerShown: false }} />
      <Stack.Screen name="challenges/[id]/results" options={{ headerShown: false }} />
      <Stack.Screen name="rewards/index" options={{ headerShown: false }} />
      <Stack.Screen name="rewards/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="statement" options={{ headerShown: false }} />
      <Stack.Screen name="requests" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/index" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/[section]" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/metric/[key]" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/product/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="products/index" options={{ headerShown: false }} />
      <Stack.Screen name="products/new" options={{ title: 'Add product' }} />
      <Stack.Screen name="tips/index" options={{ headerShown: false }} />
      <Stack.Screen name="memberships/index" options={{ headerShown: false }} />
      <Stack.Screen name="memberships/tier" options={{ headerShown: false }} />
      <Stack.Screen name="memberships/posts" options={{ headerShown: false }} />
      <Stack.Screen name="memberships/post" options={{ headerShown: false }} />
      <Stack.Screen name="memberships/members" options={{ headerShown: false }} />
      <Stack.Screen name="memberships/broadcasts" options={{ headerShown: false }} />
      <Stack.Screen name="memberships/broadcast" options={{ headerShown: false }} />
      <Stack.Screen name="tips/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="bundles/index" options={{ headerShown: false }} />
      <Stack.Screen name="bundles/new" options={{ headerShown: false }} />
      <Stack.Screen name="bundles/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="products/[id]/index" options={{ headerShown: false }} />
      <Stack.Screen name="products/[id]/variants" options={{ headerShown: false }} />
      <Stack.Screen name="inventory/index" options={{ headerShown: false }} />
      <Stack.Screen name="inventory/[id]" options={{ headerShown: false }} />
      {/* R6: tracking links */}
      <Stack.Screen name="links/index" options={{ headerShown: false }} />
      <Stack.Screen name="links/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="orders/index" options={{ headerShown: false }} />
      <Stack.Screen name="orders/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="services/index" options={{ headerShown: false }} />
      <Stack.Screen name="services/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="imports/index" options={{ headerShown: false }} />
      <Stack.Screen name="imports/new" options={{ headerShown: false }} />
      <Stack.Screen name="imports/[id]/index" options={{ headerShown: false }} />
      <Stack.Screen name="imports/[id]/map" options={{ headerShown: false }} />
      <Stack.Screen name="imports/[id]/check" options={{ headerShown: false }} />
      <Stack.Screen name="imports/[id]/finish" options={{ headerShown: false }} />
      <Stack.Screen name="imports/[id]/invite" options={{ headerShown: false }} />
      <Stack.Screen name="imports/customers" options={{ headerShown: false }} />
      <Stack.Screen
        name="products/[id]/published"
        options={{ headerShown: false, gestureEnabled: false }}
      />
    </Stack>
  );
}
