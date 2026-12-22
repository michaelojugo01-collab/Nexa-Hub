import type { ReferralEarning } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  EmptyState,
  ErrorState,
  RefreshControl,
  Screen,
  SkeletonListItem,
  Text,
} from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { EarningRow } from './EarningRow';
import { useReferralEarnings } from './use-referrals';

/** /account/refer/earnings — every referral earning, reversal and recovery, newest first. */
export function ReferralEarningsScreen() {
  const earnings = useReferralEarnings();
  const [refreshing, setRefreshing] = useState(false);
  const items = earnings.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Screen padded={false} testID="referral-earnings">
      <Stack.Screen options={{ title: copy.earnings.title }} />
      {earnings.isPending ? (
        <View className="px-5" testID="referral-earnings-loading">
          <SkeletonListItem />
          <SkeletonListItem />
          <SkeletonListItem />
        </View>
      ) : earnings.isError && !items.length ? (
        <ErrorState
          variant={isOfflineError(earnings.error) ? 'offline' : 'error'}
          message={isOfflineError(earnings.error) ? undefined : errorMessage(earnings.error)}
          onRetry={() => void earnings.refetch()}
          testID="referral-earnings-error"
        />
      ) : !items.length ? (
        <EmptyState
          icon="cash-outline"
          title={copy.earnings.empty}
          description={copy.earnings.emptyBody}
          testID="referral-earnings-empty"
        />
      ) : (
        <FlashList<ReferralEarning>
          testID="referral-earnings-list"
          data={items}
          keyExtractor={(e) => e.id}
          ListHeaderComponent={
            <Text className="px-5 pt-4 text-caption text-text-muted">{copy.earnings.inF7}</Text>
          }
          renderItem={({ item }) => (
            <View className="px-5">
              <EarningRow item={item} />
            </View>
          )}
          onEndReached={() => {
            if (earnings.hasNextPage && !earnings.isFetchingNextPage) void earnings.fetchNextPage();
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await earnings.refetch();
                setRefreshing(false);
              }}
            />
          }
        />
      )}
    </Screen>
  );
}
