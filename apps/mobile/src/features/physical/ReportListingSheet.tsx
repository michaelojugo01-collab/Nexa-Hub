import Ionicons from '@expo/vector-icons/Ionicons';
import { REPORT_DETAIL_MAX, type ReportReason } from '@nexa/api-contract';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Input, Sheet, Text } from '@/components';
import { errorMessage } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useReportListing } from './use-physical';

const words = copy.report;

/**
 * Report a physical listing (R4, POST /v1/reports with the product id). Reason → optional
 * detail → Send. What happens next (review, Remove and strike) is the server's and admin's.
 */
export function ReportListingSheet({
  visible,
  onClose,
  productId,
  testID = 'report-listing',
}: {
  visible: boolean;
  onClose: () => void;
  productId: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const send = useReportListing(productId);

  function close() {
    setReason(null);
    setDetail('');
    send.reset();
    onClose();
  }

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={send.isSuccess ? words.sentTitle : words.title}
      testID={testID}>
      {send.isSuccess ? (
        <View className="gap-4 pb-2" testID={`${testID}-done`}>
          <View className="flex-row items-center gap-3">
            <Ionicons name="checkmark-circle" size={28} color={colors.success} />
            <Text className="flex-1 text-body text-text">{words.sent}</Text>
          </View>
          <Button label={words.done} onPress={close} testID={`${testID}-close`} />
        </View>
      ) : (
        <View className="gap-3 pb-2">
          <View accessibilityRole="radiogroup">
            {words.reasons.map((r) => {
              const selected = reason === r.key;
              return (
                <Pressable
                  key={r.key}
                  onPress={() => setReason(r.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={r.label}
                  testID={`${testID}-reason-${r.key}`}
                  className="min-h-12 flex-row items-center gap-3 border-b border-border py-3">
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={selected ? colors.text : colors.textMuted}
                  />
                  <Text className="flex-1 text-body text-text">{r.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {reason ? (
            <Input
              label={words.detail}
              value={detail}
              onChangeText={setDetail}
              maxLength={REPORT_DETAIL_MAX}
              multiline
              placeholder={words.detailHint}
              testID={`${testID}-detail`}
            />
          ) : null}
          {send.isError ? (
            <Text className="text-body-sm text-error" testID={`${testID}-error`}>
              {errorMessage(send.error)}
            </Text>
          ) : null}
          <Button
            label={words.send}
            onPress={() => reason && send.mutate({ reason, detail: detail.trim() || undefined })}
            disabled={!reason}
            loading={send.isPending}
            testID={`${testID}-send`}
          />
        </View>
      )}
    </Sheet>
  );
}
