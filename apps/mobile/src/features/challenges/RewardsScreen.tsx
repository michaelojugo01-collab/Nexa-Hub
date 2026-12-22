import type { MyReward } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Badge, Card, EmptyState, ErrorState, Screen, Skeleton, Text } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';

import { copy } from './copy';
import { useRewards } from './use-challenges';

const words = copy.rewards;

/** /seller/rewards (R12): what I won that Nexa sends me, and where each one is. */
export function RewardsScreen() {
  const on = useFeatureFlag('rewards');
  const rewards = useRewards();
  return (
    <Screen padded={false} edges={['top']} testID="rewards-screen">
      <ItemHeader title={words.title} testID="rewards-header" />
      {!on ? (
        <EmptyState icon="gift-outline" title={words.off} testID="rewards-off" />
      ) : (
        <FlashList<MyReward>
          testID="rewards-list"
          data={rewards.data?.pages.flatMap((p) => p.data) ?? []}
          keyExtractor={(r) => r.id}
          ListEmptyComponent={
            rewards.isPending ? (
              <View className="gap-3 px-5" testID="rewards-loading">
                <Skeleton className="h-24 w-full rounded-lg" />
                <Skeleton className="h-24 w-full rounded-lg" />
              </View>
            ) : rewards.isError ? (
              <ErrorState
                variant={isOfflineError(rewards.error) ? 'offline' : 'error'}
                message={errorMessage(rewards.error)}
                onRetry={() => void rewards.refetch()}
                retrying={rewards.isFetching}
                testID="rewards-error"
              />
            ) : (
              <EmptyState
                icon="gift-outline"
                title={words.empty}
                description={words.emptyBody}
                testID="rewards-empty"
              />
            )
          }
          renderItem={({ item: r }) => (
            <Card
              onPress={() => router.push(`/seller/rewards/${r.id}`)}
              accessibilityLabel={`${r.title}, ${r.statusLine}`}
              className="mx-5 mb-3 gap-2"
              testID={`reward-${r.id}`}>
              <View className="flex-row items-start gap-3">
                <Text variant="subheading" className="flex-1 text-text">
                  {r.title}
                </Text>
                {r.status === 'to_claim' ? <Badge label={words.toClaim} variant="warning" /> : null}
              </View>
              <Text className="text-body-sm text-text-muted">{words.from(r.challengeName)}</Text>
              <Text className="text-body-sm text-text">{r.statusLine}</Text>
            </Card>
          )}
          onEndReached={() => {
            if (rewards.hasNextPage && !rewards.isFetchingNextPage) void rewards.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          contentContainerStyle={{ paddingTop: spacing[4], paddingBottom: spacing[6] }}
        />
      )}
    </Screen>
  );
}
