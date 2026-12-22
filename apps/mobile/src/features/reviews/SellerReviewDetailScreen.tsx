import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, EmptyState, ErrorState, Input, Screen, Skeleton, Text } from '@/components';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { ReportReviewSheet } from './ReportReviewSheet';
import { ReviewCard } from './ReviewCard';
import { useReplyToReview, useSellerReview } from './use-reviews';

/**
 * /seller/reviews/{id}: the buyer's review (never editable here), one public reply that can be
 * edited, the server's reply tips, and Report. Opened by the "New review" notification.
 */
export function SellerReviewDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const review = useSellerReview(id);
  const reply = useReplyToReview(id);
  const [draft, setDraft] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const r = review.data;
  const editing = draft !== null;
  const replyMax = 1000;

  function send() {
    const text = (draft ?? '').trim();
    if (!text) return;
    reply.mutate(text, {
      onSuccess: () => {
        haptics.success();
        setDraft(null);
        toast.show(copy.seller.replyPosted, 'success');
      },
      onError: () => haptics.error(),
    });
  }

  let body;
  if (review.isPending) {
    body = (
      <View className="gap-3 px-5 pt-4" testID="seller-review-loading">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </View>
    );
  } else if (review.isError) {
    body =
      errorCode(review.error) === 'NOT_FOUND' ? (
        <EmptyState
          icon="help-circle-outline"
          title="Review not found"
          description="It may have been removed."
          testID="seller-review-not-found"
        />
      ) : (
        <ErrorState
          variant={isOfflineError(review.error) ? 'offline' : 'error'}
          message={errorMessage(review.error)}
          onRetry={() => void review.refetch()}
          retrying={review.isFetching}
          testID="seller-review-error"
        />
      );
  } else {
    const showBox = editing || (!r!.reply && r!.canReply);
    body = (
      <View className="gap-4 px-5 pb-6">
        <ReviewCard
          review={{ ...r!, reply: editing ? null : r!.reply }}
          showProduct
          testID="seller-review-card"
        />
        <Text className="text-caption text-text-muted" testID="seller-review-order">
          {copy.seller.order(r!.orderRef)}
          {r!.statusMessage ? ` · ${r!.statusMessage}` : ''}
        </Text>
        {showBox ? (
          <View className="gap-3" testID="seller-review-reply-box">
            <Input
              label={copy.seller.replyLabel}
              helper={copy.sheet.counter((draft ?? '').length, replyMax)}
              value={draft ?? ''}
              onChangeText={setDraft}
              maxLength={replyMax}
              multiline
              placeholder={copy.seller.replyPlaceholder}
              testID="seller-review-reply-input"
            />
            <Text className="text-caption text-text-muted">{copy.seller.replyNote}</Text>
            {reply.isError ? (
              <Text className="text-body-sm text-error" testID="seller-review-reply-error">
                {errorMessage(reply.error)}
              </Text>
            ) : null}
            {r!.replyGuidance.length ? (
              <Card className="gap-2" testID="seller-review-tips">
                <Text className="font-display text-label uppercase text-text-muted">
                  {copy.seller.tipsTitle}
                </Text>
                {r!.replyGuidance.map((tip) => (
                  <View key={tip} className="flex-row gap-2">
                    <Ionicons name="checkmark" size={16} color={colors.textMuted} />
                    <Text className="flex-1 text-body-sm text-text">{tip}</Text>
                  </View>
                ))}
              </Card>
            ) : null}
          </View>
        ) : r!.reply && r!.canEditReply ? (
          <View className="flex-row">
            <Button
              label={copy.seller.editReply}
              variant="secondary"
              size="sm"
              onPress={() => setDraft(r!.reply!.text)}
              testID="seller-review-edit-reply"
            />
          </View>
        ) : null}
        <Text className="text-caption text-text-muted" testID="seller-review-cant-edit">
          {copy.seller.cantEdit}
        </Text>
        {r!.viewer.canReport || r!.viewer.reported ? (
          <View className="flex-row">
            <Button
              label={r!.viewer.reported ? copy.card.reported : copy.seller.report}
              variant="ghost"
              size="sm"
              disabled={r!.viewer.reported}
              icon={<Ionicons name="flag-outline" size={16} color={colors.text} />}
              onPress={() => setReporting(true)}
              testID="seller-review-report"
            />
          </View>
        ) : null}
      </View>
    );
  }

  const showFooter = !!r && (editing || (!r.reply && r.canReply));
  return (
    <Screen
      padded={false}
      edges={['bottom']}
      scroll
      footer={
        showFooter ? (
          <Button
            label={editing && r?.reply ? copy.seller.saveReply : copy.seller.reply}
            onPress={send}
            disabled={!(draft ?? '').trim()}
            loading={reply.isPending}
            fullWidth
            testID="seller-review-reply-send"
          />
        ) : undefined
      }
      testID="seller-review">
      <Stack.Screen options={{ title: copy.seller.detailTitle }} />
      {body}
      <ReportReviewSheet
        reviewId={reporting && r ? r.id : null}
        onClose={() => {
          setReporting(false);
          void review.refetch();
        }}
      />
    </Screen>
  );
}
