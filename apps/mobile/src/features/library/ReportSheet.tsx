import Ionicons from '@expo/vector-icons/Ionicons';
import { REPORT_DETAIL_MAX, type Report, type ReportReason } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Input, Sheet, Text } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

import { reportReasons, reportStatusWords } from './library-ui';
import { patchLibraryItem } from './use-library';

/**
 * Report this content (proposed POST /v1/reports). Three taps from the Report button:
 * reason → (optional detail) → Send. Then the status, which also shows on the library item.
 */
export function ReportSheet({
  visible,
  onClose,
  productId,
  entitlementId,
  existing,
  testID = 'report-sheet',
}: {
  visible: boolean;
  onClose: () => void;
  productId: string;
  entitlementId: string;
  existing?: Report | null;
  testID?: string;
}) {
  const { colors } = useTheme();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const send = useMutation({
    mutationFn: () =>
      api.createReport({
        productId,
        entitlementId,
        reason: reason!,
        detail: detail.trim() || undefined,
      }),
    onSuccess: (report) => patchLibraryItem(entitlementId, (i) => ({ ...i, report })),
  });

  function close() {
    setReason(null);
    setDetail('');
    send.reset();
    onClose();
  }

  const sent = send.data;
  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={sent ? 'Thanks for telling us' : 'Report this content'}
      testID={testID}>
      {sent ? (
        <View className="gap-4 pb-2" testID={`${testID}-done`}>
          <View className="flex-row items-center gap-3">
            <Ionicons name="checkmark-circle" size={28} color={colors.success} />
            <Text className="flex-1 text-sm text-text" testID={`${testID}-status`}>
              {reportStatusWords[sent.status]}
            </Text>
          </View>
          <Text className="text-xs text-text-muted">
            You can see the status on this item in your library.
          </Text>
          <Button label="Done" onPress={close} testID={`${testID}-close`} />
        </View>
      ) : (
        <View className="gap-3 pb-2">
          {existing ? (
            <Text className="text-xs text-text-muted" testID={`${testID}-existing`}>
              {reportStatusWords[existing.status]} Sending again updates it.
            </Text>
          ) : null}
          <View accessibilityRole="radiogroup">
            {reportReasons.map((r) => {
              const selected = reason === r.key;
              return (
                <Pressable
                  key={r.key}
                  onPress={() => setReason(r.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={r.label}
                  testID={`${testID}-reason-${r.key}`}
                  className="flex-row items-center gap-3 border-b border-border py-3">
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={selected ? colors.text : colors.textMuted}
                  />
                  <Text className="flex-1 text-sm text-text">{r.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {reason ? (
            <Input
              label="Anything else? (optional)"
              value={detail}
              onChangeText={setDetail}
              maxLength={REPORT_DETAIL_MAX}
              multiline
              placeholder="For example: pages 40 to 44 are blank"
              testID={`${testID}-detail`}
            />
          ) : null}
          {send.isError ? (
            <Text className="text-sm text-error" testID={`${testID}-error`}>
              {errorMessage(send.error)}
            </Text>
          ) : null}
          <Button
            label="Send report"
            onPress={() => send.mutate()}
            disabled={!reason}
            loading={send.isPending}
            testID={`${testID}-send`}
          />
        </View>
      )}
    </Sheet>
  );
}
