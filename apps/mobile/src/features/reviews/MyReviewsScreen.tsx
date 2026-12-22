import type { OwnReview, ReviewWaiting } from '@nexa/api-contract';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  ListItem,
  Screen,
  SkeletonListItem,
  Text,
} from '@/components';
import { shortDate } from '@/features/checkout/order-ui';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { ReviewCard } from './ReviewCard';
import { ReviewSheet } from './ReviewSheet';
import { useDeleteReview, useMyReviews } from './use-reviews';

const STATUS_VARIANT = {
  published: 'success',
  held: 'warning',
  hidden_refunded: 'neutral',
  hidden: 'neutral',
} as const;

/**
 * /account/reviews: orders waiting for a review (the server's list) and the buyer's own reviews
 * with their status (published, being checked, hidden after a refund). Edit and Delete show
 * only when the server says so. `?write={orderId}` opens the review sheet (the notification).
 */
export function MyReviewsScreen() {
  const { write } = useLocalSearchParams<{ write?: string }>();
  const on = useFeatureFlag('reviews');
  const list = useMyReviews();
  const remove = useDeleteReview();
  const [picked, setSheet] = useState<{ orderId: string; existing: OwnReview | null } | null>(null);
  // `?write=` (the "How was it?" notification) opens the sheet until it is closed.
  const sheet = picked ?? (on && write ? { orderId: write, existing: null } : null);

  const waiting = list.data?.pages[0]?.waiting ?? [];
  const mine = list.data?.pages.flatMap((p) => p.data) ?? [];

  function confirmDelete(r: OwnReview) {
    Alert.alert(copy.mine.deleteTitle, copy.mine.deleteBody, [
      { text: copy.mine.cancel, style: 'cancel' },
      {
        text: copy.mine.deleteConfirm,
        style: 'destructive',
        onPress: () =>
          remove.mutate(r.id, { onError: (e) => toast.show(errorMessage(e), 'error') }),
      },
    ]);
  }

  let body;
  if (!on) {
    body = (
      <EmptyState
        icon="star-outline"
        title={copy.mine.emptyTitle}
        description={copy.mine.empty}
        testID="my-reviews-off"
      />
    );
  } else if (list.isPending) {
    body = (
      <View className="px-5" testID="my-reviews-loading">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonListItem key={i} />
        ))}
      </View>
    );
  } else if (list.isError && !mine.length && !waiting.length) {
    body = (
      <ErrorState
        variant={isOfflineError(list.error) ? 'offline' : 'error'}
        message={errorMessage(list.error)}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
        testID="my-reviews-error"
      />
    );
  } else if (!mine.length && !waiting.length) {
    body = (
      <EmptyState
        icon="star-outline"
        title={copy.mine.emptyTitle}
        description={copy.mine.empty}
        testID="my-reviews-empty"
      />
    );
  } else {
    body = (
      <View className="gap-6 px-5 pb-8 pt-3">
        {waiting.length ? (
          <View className="gap-1" testID="my-reviews-waiting">
            <Text
              accessibilityRole="header"
              className="font-display text-label uppercase text-text-muted">
              {copy.mine.waitingTitle}
            </Text>
            {waiting.map((w, i) => (
              <WaitingRow
                key={w.orderId}
                item={w}
                last={i === waiting.length - 1}
                onPress={() => setSheet({ orderId: w.orderId, existing: null })}
              />
            ))}
          </View>
        ) : null}
        {mine.length ? (
          <View testID="my-reviews-list">
            <Text
              accessibilityRole="header"
              className="font-display text-label uppercase text-text-muted">
              {copy.mine.reviewsTitle}
            </Text>
            {mine.map((r) => (
              <ReviewCard
                key={r.id}
                review={r}
                showProduct
                testID={`my-review-${r.id}`}
                footer={
                  <View className="gap-2">
                    <View className="flex-row flex-wrap items-center gap-2">
                      <Badge
                        label={copy.mine.status[r.status]}
                        variant={STATUS_VARIANT[r.status]}
                        icon={r.status === 'published' ? undefined : 'eye-off-outline'}
                        testID={`my-review-${r.id}-status`}
                      />
                      {r.statusMessage ? (
                        <Text className="flex-1 text-caption text-text-muted">
                          {r.statusMessage}
                        </Text>
                      ) : null}
                    </View>
                    {r.canEdit || r.canDelete ? (
                      <View className={r.canEdit ? 'flex-row gap-2' : '-ml-4 flex-row'}>
                        {r.canEdit ? (
                          <Button
                            label={copy.mine.edit}
                            size="sm"
                            variant="secondary"
                            onPress={() => setSheet({ orderId: r.orderId, existing: r })}
                            testID={`my-review-${r.id}-edit`}
                          />
                        ) : null}
                        {r.canDelete ? (
                          <Button
                            label={copy.mine.delete}
                            size="sm"
                            variant="ghost"
                            onPress={() => confirmDelete(r)}
                            testID={`my-review-${r.id}-delete`}
                          />
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                }
              />
            ))}
            {list.hasNextPage ? (
              <Button
                label="Show more"
                variant="ghost"
                onPress={() => void list.fetchNextPage()}
                loading={list.isFetchingNextPage}
                testID="my-reviews-more"
              />
            ) : null}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <Screen padded={false} scroll testID="my-reviews">
      <Stack.Screen options={{ title: copy.mine.title }} />
      {body}
      <ReviewSheet
        orderId={sheet?.orderId ?? null}
        existing={sheet?.existing ?? null}
        onClose={() => {
          setSheet(null);
          if (write) router.setParams({ write: undefined });
        }}
      />
    </Screen>
  );
}

function WaitingRow({
  item,
  last,
  onPress,
}: {
  item: ReviewWaiting;
  last: boolean;
  onPress: () => void;
}) {
  return (
    <ListItem
      title={item.product.title}
      subtitle={`${copy.mine.waitingRow(item.storeName)} · ${shortDate(item.completedAt)}`}
      left={
        item.product.imageUrl ? (
          <Image
            source={{ uri: item.product.imageUrl }}
            contentFit="cover"
            accessible={false}
            className="h-12 w-12 rounded-md bg-surface-muted"
          />
        ) : undefined
      }
      icon={item.product.imageUrl ? undefined : 'star-outline'}
      onPress={onPress}
      accessibilityHint={copy.prompt.action}
      last={last}
      testID={`my-reviews-waiting-${item.orderId}`}
    />
  );
}
