import type { Review, ReviewSort } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip, EmptyState, ErrorState, Screen, Skeleton, SkeletonListItem } from '@/components';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

import { copy } from './copy';
import { RatingSummaryView } from './RatingSummaryView';
import { ReportReviewSheet } from './ReportReviewSheet';
import { ReviewCard } from './ReviewCard';
import { useReviewList } from './use-reviews';

const SORTS: ReviewSort[] = ['recent', 'highest', 'lowest'];
const STARS = [5, 4, 3, 2, 1] as const;

/**
 * /reviews/product/{id} and /reviews/store/{slug}: every review in the server's order, with
 * sort and a stars filter (both sent to the server; the app never filters or re-orders).
 */
export function ReviewsListScreen() {
  const params = useLocalSearchParams<{ kind: string; id: string }>();
  const kind = params.kind === 'store' ? 'store' : 'product';
  const id = params.id ?? '';
  const on = useFeatureFlag('reviews');
  const [sort, setSort] = useState<ReviewSort>('recent');
  const [stars, setStars] = useState<number | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const signedIn = useAuthStore((s) => s.status === 'signedIn' && !s.onboarding);
  const list = useReviewList(kind, id, sort, stars);
  const summary = list.data?.pages[0]?.summary;
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

  function report(r: Review) {
    if (!signedIn) {
      promptSignUp('report', `/reviews/${kind}/${encodeURIComponent(id)}`);
      return;
    }
    setReporting(r.id);
  }

  // Nothing to sort or filter until there is a review.
  const none = summary?.count === 0;
  const header = none ? null : (
    <View className="gap-4 pb-2 pt-3">
      {summary ? <RatingSummaryView summary={summary} testID="reviews-summary" /> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="-mx-5"
        contentContainerClassName="gap-2 px-5"
        accessibilityLabel={copy.list.sort}
        testID="reviews-sorts">
        {SORTS.map((s) => (
          <Chip
            key={s}
            label={copy.list.sorts[s]}
            selected={sort === s}
            onPress={() => setSort(s)}
            testID={`reviews-sort-${s}`}
          />
        ))}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="-mx-5"
        contentContainerClassName="gap-2 px-5"
        testID="reviews-stars">
        <Chip
          label={copy.list.allStars}
          selected={stars === null}
          onPress={() => setStars(null)}
          testID="reviews-stars-all"
        />
        {STARS.map((n) => (
          <Chip
            key={n}
            label={copy.list.starsChip(n)}
            selected={stars === n}
            onPress={() => setStars(n)}
            testID={`reviews-stars-${n}`}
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
        title={copy.list.emptyTitle}
        description={copy.summary.empty}
        testID="reviews-off"
      />
    );
  } else if (list.isPending) {
    body = (
      <View className="gap-3 px-5 pt-3" testID="reviews-loading">
        <Skeleton className="h-24 w-full" />
        {[0, 1, 2, 3].map((i) => (
          <SkeletonListItem key={i} />
        ))}
      </View>
    );
  } else if (list.isError && rows.length === 0) {
    body = (
      <ErrorState
        variant={isOfflineError(list.error) ? 'offline' : 'error'}
        message={errorMessage(list.error)}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
        testID="reviews-error"
      />
    );
  } else {
    body = (
      <FlashList
        data={rows}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={<View className="px-5">{header}</View>}
        ListEmptyComponent={
          <EmptyState
            icon="star-outline"
            title={copy.list.emptyTitle}
            description={stars ? copy.list.emptyFiltered : copy.summary.empty}
            testID="reviews-empty"
          />
        }
        renderItem={({ item }) => (
          <View className="px-5">
            <ReviewCard
              review={item}
              onReport={report}
              guest={!signedIn}
              showProduct={kind === 'store'}
            />
          </View>
        )}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        testID="reviews-list"
      />
    );
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="reviews-screen">
      <ItemHeader title={copy.list.title} testID="reviews-header" />
      <View className="flex-1">{body}</View>
      <ReportReviewSheet reviewId={reporting} onClose={() => setReporting(null)} />
    </Screen>
  );
}
