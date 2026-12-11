import { router } from 'expo-router';
import { View } from 'react-native';

import { Badge, EmptyState, ErrorState, Screen, Skeleton, Text } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { SetupChecklist } from '@/features/launch/SetupChecklist';
import { SellerStoreHome } from '@/features/products/SellerStoreHome';
import { useMyStore } from '@/features/stores/use-my-store';
import { useAuthStore } from '@/stores/auth-store';

import { isSeller } from './is-seller';

/**
 * Create/Store tab, decided by the server: buyers and sellers with no store (GET /v1/me/store
 * → 404) start the fast path (onboarding Phase 3); sellers with a store get the dashboard.
 */
export function StoreTabScreen() {
  const user = useAuthStore((s) => s.user);
  const seller = isSeller(user);
  const myStore = useMyStore(seller);

  // A seller with a store: dashboard and products in one scrolling list.
  if (seller && myStore.data) return <SellerStoreHome store={myStore.data} />;

  return (
    <Screen testID="store-screen" scroll>
      <View className="flex-row items-center gap-2 pb-4 pt-4">
        <Text accessibilityRole="header" className="text-2xl font-display text-text">
          {seller ? 'Your store' : 'Sell on Nexa'}
        </Text>
        {seller ? <Badge label="Seller" variant="chrome" testID="store-seller-badge" /> : null}
      </View>

      <View className="-mx-5 pb-4">
        <SetupChecklist testID="store-checklist" />
      </View>
      {!seller ? (
        <EmptyState
          icon="rocket-outline"
          title="Start selling"
          description="Turn your skills, notes, designs or products into income. One tap, no approval."
          actionLabel="Become a seller"
          onAction={() => router.push('/seller/launch')}
          testID="store-buyer-state"
        />
      ) : myStore.isPending ? (
        <View className="gap-3" testID="store-loading" accessibilityLabel="Loading your store">
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-10 w-full" />
        </View>
      ) : myStore.isError ? (
        <ErrorState
          variant={isOfflineError(myStore.error) ? 'offline' : 'error'}
          message={errorMessage(myStore.error)}
          onRetry={() => void myStore.refetch()}
          retrying={myStore.isFetching}
          testID="store-error"
        />
      ) : (
        <EmptyState
          icon="storefront-outline"
          title="Launch your store"
          description="Your store and first product in about 5 minutes. You can finish later."
          actionLabel="Launch my store"
          onAction={() => router.push('/seller/launch')}
          testID="store-setup-intro"
        />
      )}
    </Screen>
  );
}
