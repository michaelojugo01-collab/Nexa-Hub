import { router } from 'expo-router';

import { EmptyState, Screen } from '@/components';

/**
 * A seller screen opened by someone who isn't a seller (an old link or notification). The
 * server refuses these anyway (NOT_SELLER); this replaces a "Try again" that could never work
 * with the way in: the Store tab, which has "Become a seller".
 */
export function SellerOnly() {
  return (
    <Screen testID="seller-only">
      <EmptyState
        icon="storefront-outline"
        title="This is for sellers"
        description="Start selling to see earnings, payouts, analytics and requests on your orders."
        actionLabel="Start selling"
        onAction={() => router.replace('/store')}
        testID="seller-only-state"
      />
    </Screen>
  );
}
