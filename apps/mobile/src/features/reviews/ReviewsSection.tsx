import type { RatingSummary, Review } from '@nexa/api-contract';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Skeleton, Text } from '@/components';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

import { copy } from './copy';
import { RatingSummaryView } from './RatingSummaryView';
import { ReportReviewSheet } from './ReportReviewSheet';
import { ReviewCard } from './ReviewCard';
import { useReviewList } from './use-reviews';

/**
 * Reviews on a product or store page: the server's summary, the three most recent reviews and
 * "See all". Nothing at all while the `reviews` flag is off.
 */
export function ReviewsSection({
  kind,
  id,
  summary,
  testID = 'reviews-section',
}: {
  kind: 'product' | 'store';
  /** Product id or store slug. */
  id: string;
  /** The page's own copy of the summary (shown while the list loads). */
  summary?: RatingSummary | null;
  testID?: string;
}) {
  const on = useFeatureFlag('reviews');
  const list = useReviewList(kind, id, 'recent', null, 3);
  const [reporting, setReporting] = useState<string | null>(null);
  const signedIn = useAuthStore((s) => s.status === 'signedIn' && !s.onboarding);
  if (!on) return null;

  const page = list.data?.pages[0];
  const shown = page?.summary ?? summary ?? null;
  const reviews = page?.data ?? [];
  const href = `/reviews/${kind}/${encodeURIComponent(id)}` as Href;

  function report(r: Review) {
    if (!signedIn) {
      promptSignUp('report', href as string);
      return;
    }
    setReporting(r.id);
  }

  return (
    <View className="gap-2" testID={testID}>
      <Text accessibilityRole="header" className="font-display text-heading text-text">
        {copy.summary.title}
      </Text>
      {shown ? (
        <RatingSummaryView summary={shown} testID={`${testID}-summary`} />
      ) : list.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : null}
      {list.isPending && !reviews.length ? (
        <View className="gap-2" accessibilityLabel={copy.summary.loading}>
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </View>
      ) : shown && shown.count === 0 ? (
        <Text className="text-body-sm text-text-muted" testID={`${testID}-empty`}>
          {copy.summary.empty}
        </Text>
      ) : (
        reviews.map((r) => (
          <ReviewCard
            key={r.id}
            review={r}
            onReport={report}
            guest={!signedIn}
            showProduct={kind === 'store'}
          />
        ))
      )}
      {shown && shown.count > reviews.length && reviews.length > 0 ? (
        <Button
          label={copy.summary.seeAll(shown.count)}
          variant="secondary"
          onPress={() => router.push(href)}
          testID={`${testID}-see-all`}
        />
      ) : null}
      <ReportReviewSheet reviewId={reporting} onClose={() => setReporting(null)} />
    </View>
  );
}
