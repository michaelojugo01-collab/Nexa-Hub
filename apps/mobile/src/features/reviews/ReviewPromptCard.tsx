import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { useFeatureFlag } from '@/lib/flags';

import { copy } from './copy';
import { ReviewSheet } from './ReviewSheet';
import { useMyReviews, useReviewEligibility } from './use-reviews';

/**
 * "How was it?" for one order: shows only when the server says this order can be reviewed now.
 * Neutral words from the server; "Not now" hides it for this visit.
 */
export function ReviewPromptCard({
  orderId,
  className,
  testID = 'review-prompt',
}: {
  orderId: string | null | undefined;
  className?: string;
  testID?: string;
}) {
  const on = useFeatureFlag('reviews');
  const eligibility = useReviewEligibility(on && orderId ? orderId : null);
  const [hidden, setHidden] = useState(false);
  const [writing, setWriting] = useState<string | null>(null);
  const e = eligibility.data;
  if (!on || !orderId || hidden || !e?.allowed) {
    // Keep the sheet mounted while it shows its "Thanks" step.
    return writing ? (
      <ReviewSheet orderId={writing} onClose={() => setWriting(null)} testID={`${testID}-sheet`} />
    ) : null;
  }
  return (
    <View className={className}>
      <Card className="gap-3" testID={testID}>
        <View className="gap-1">
          <Text accessibilityRole="header" className="font-display text-subheading text-text">
            {e.prompt}
          </Text>
          <Text className="text-body-sm text-text-muted" numberOfLines={2}>
            {e.product.title}
          </Text>
        </View>
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button
              label={copy.prompt.action}
              size="sm"
              onPress={() => setWriting(orderId)}
              fullWidth
              testID={`${testID}-write`}
            />
          </View>
          <Button
            label={copy.prompt.later}
            size="sm"
            variant="ghost"
            onPress={() => setHidden(true)}
            testID={`${testID}-later`}
          />
        </View>
      </Card>
      <ReviewSheet orderId={writing} onClose={() => setWriting(null)} testID={`${testID}-sheet`} />
    </View>
  );
}

/** Library: the first order the server lists as waiting for a review. */
export function WaitingReviewPrompt({ className }: { className?: string }) {
  const on = useFeatureFlag('reviews');
  const mine = useMyReviews();
  const first = on ? mine.data?.pages[0]?.waiting[0] : undefined;
  if (!first) return null;
  return (
    <ReviewPromptCard
      orderId={first.orderId}
      className={className}
      testID="library-review-prompt"
    />
  );
}
