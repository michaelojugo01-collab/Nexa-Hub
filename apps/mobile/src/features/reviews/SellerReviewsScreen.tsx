import { FlashList } from '@shopify/flash-list';
import { Stack, router, type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Badge,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Screen,
  Skeleton,
  SkeletonListItem,
} from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';

import { copy } from './copy';
import { RatingSummaryView } from './RatingSummaryView';
import { RatingTrendCard } from './RatingTrendCard';
import { ReviewCard } from './ReviewCard';
import { useSellerReviews, type SellerReviewFilter } from './use-reviews';

const FILTERS: SellerReviewFilter[] = ['all', 'unreplied', 'low'];

/**
 * /seller/reviews: every review of the seller's products, the server's summary, the weekly
 * rating trend and the "not replied" count. A review opens its detail with the reply box.
 */
export function SellerReviewsScreen() {
  const on = useFeatureFlag('reviews');
  const [filter, setFilter] = useState<SellerReviewFilter>('all');
  const list = useSellerReviews(filter);
  const first = list.data?.pages[0];
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

  const header = (
    <View className="gap-4 px-5 pb-2 pt-3">
      {first ? <RatingSummaryView summary={first.summary} testID="seller-reviews-summary" /> : null}
      {first && first.summary.count > 0 ? <RatingTrendCard /> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="-mx-5"
        contentContainerClassName="gap-2 px-5"
        testID="seller-reviews-filters">
        {FILTERS.map((f) => (
          <Chip
            key={f}
            label={
              f === 'unreplied' && first?.unrepliedCount
                ? `${copy.seller.filters[f]} (${first.unrepliedCount})`
                : copy.seller.filters[f]
            }
            selected={filter === f}
            onPress={() => setFilter(f)}
            testID={`seller-reviews-filter-${f}`}
          />
        ))}
      </ScrollView>
    </View>
  );

  let body;
  if (!on) {
    body = (
      <EmptyState
        icon="star-outline"
        title={copy.seller.emptyTitle}
        description={copy.seller.empty}
        testID="seller-reviews-off"
      />
    );
  } else if (list.isPending) {
    body = (
      <View className="gap-3 px-5 pt-3" testID="seller-reviews-loading">
        <Skeleton className="h-24 w-full" />
        {[0, 1, 2].map((i) => (
          <SkeletonListItem key={i} />
        ))}
      </View>
    );
  } else if (list.isError && !rows.length) {
    body = (
      <ErrorState
        variant={isOfflineError(list.error) ? 'offline' : 'error'}
        message={errorMessage(list.error)}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
        testID="seller-reviews-error"
      />
    );
  } else {
    body = (
      <FlashList
        data={rows}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <EmptyState
            icon="star-outline"
            title={copy.seller.emptyTitle}
            description={
              first && first.summary.count > 0 ? copy.seller.emptyFiltered : copy.seller.empty
            }
            testID="seller-reviews-empty"
          />
        }
        renderItem={({ item }) => (
          <View className="px-5">
            <ReviewCard
              review={item}
              showProduct
              testID={`seller-review-${item.id}`}
              footer={
                <View className="flex-row items-center gap-2">
                  <Badge
                    label={item.reply ? copy.seller.replied : copy.seller.needsReply}
                    variant={item.reply ? 'success' : 'neutral'}
                    icon={item.reply ? undefined : 'chatbubble-outline'}
                  />
                  <View className="flex-1" />
                  <Button
                    label={item.canReply ? copy.seller.replyOpen : copy.seller.detailTitle}
                    size="sm"
                    variant={item.canReply ? 'primary' : 'secondary'}
                    onPress={() => router.push(`/seller/reviews/${item.id}` as Href)}
                    testID={`seller-review-${item.id}-open`}
                  />
                </View>
              }
            />
          </View>
        )}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        testID="seller-reviews-list"
      />
    );
  }

  return (
    <Screen padded={false} edges={['bottom']} testID="seller-reviews">
      <Stack.Screen options={{ title: copy.seller.title }} />
      {body}
    </Screen>
  );
}
