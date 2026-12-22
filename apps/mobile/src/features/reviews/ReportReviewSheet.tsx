import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReviewReportReason } from '@nexa/api-contract';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Input, Sheet, Text } from '@/components';
import { errorMessage } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useReportReview } from './use-reviews';

const REASONS = Object.keys(copy.report.reasons) as ReviewReportReason[];

/**
 * Report a review (anyone signed in, sellers included). Reason → optional detail → Send; the
 * server's receipt words afterwards. Limits (one per review, a few a day) are the server's.
 */
export function ReportReviewSheet({
  reviewId,
  onClose,
  testID = 'report-review-sheet',
}: {
  reviewId: string | null;
  onClose: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const [reason, setReason] = useState<ReviewReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const send = useReportReview();

  function close() {
    setReason(null);
    setDetail('');
    send.reset();
    onClose();
  }

  const sent = send.data;
  return (
    <Sheet
      visible={reviewId !== null}
      onClose={close}
      title={sent ? copy.report.doneTitle : copy.report.title}
      testID={testID}>
      {sent ? (
        <View className="gap-4 pb-2" testID={`${testID}-done`}>
          <View className="flex-row items-center gap-3">
            <Ionicons name="checkmark-circle" size={28} color={colors.success} />
            <Text className="flex-1 text-body text-text">{sent.message}</Text>
          </View>
          <Button label={copy.report.done} onPress={close} testID={`${testID}-close`} />
        </View>
      ) : (
        <View className="gap-3 pb-2">
          <View accessibilityRole="radiogroup">
            {REASONS.map((key) => {
              const selected = reason === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setReason(key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={copy.report.reasons[key]}
                  testID={`${testID}-reason-${key}`}
                  className="min-h-12 flex-row items-center gap-3 border-b border-border py-3">
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={selected ? colors.text : colors.textMuted}
                  />
                  <Text className="flex-1 text-body text-text">{copy.report.reasons[key]}</Text>
                </Pressable>
              );
            })}
          </View>
          {reason ? (
            <Input
              label={copy.report.detail}
              value={detail}
              onChangeText={setDetail}
              maxLength={500}
              multiline
              testID={`${testID}-detail`}
            />
          ) : null}
          {send.isError ? (
            <Text className="text-body-sm text-error" testID={`${testID}-error`}>
              {errorMessage(send.error)}
            </Text>
          ) : null}
          <Button
            label={copy.report.send}
            onPress={() =>
              reviewId &&
              reason &&
              send.mutate({ id: reviewId, body: { reason, detail: detail.trim() || null } })
            }
            disabled={!reason}
            loading={send.isPending}
            fullWidth
            testID={`${testID}-send`}
          />
        </View>
      )}
    </Sheet>
  );
}
