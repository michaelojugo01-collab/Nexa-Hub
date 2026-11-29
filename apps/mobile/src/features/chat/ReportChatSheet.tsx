import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReportReason } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button, Input, Sheet } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';

export type ReportTarget = { type: 'message' | 'conversation' | 'user'; id: string };
const REASONS = ['scam', 'spam', 'harassment', 'inappropriate', 'other'] as const;

/** Report a message, a chat or a person (POST /v1/reports with a target). */
export function ReportChatSheet({
  target,
  onClose,
}: {
  target: ReportTarget | null;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [reason, setReason] = useState<(typeof REASONS)[number] | null>(null);
  const [detail, setDetail] = useState('');
  const send = useMutation({
    mutationFn: () =>
      api.createReport({
        target: target!,
        reason: reason as ReportReason,
        detail: detail.trim() || undefined,
      }),
    onSuccess: () => {
      toast.show(copy.report.sent, 'success');
      close();
    },
  });
  function close() {
    setReason(null);
    setDetail('');
    send.reset();
    onClose();
  }
  return (
    <Sheet visible={!!target} onClose={close} title={copy.report.title} testID="chat-report-sheet">
      <View className="gap-2 pb-2">
        <Text className="text-sm font-semibold text-text">{copy.report.question}</Text>
        {REASONS.map((r) => (
          <Pressable
            key={r}
            onPress={() => setReason(r)}
            accessibilityRole="radio"
            accessibilityState={{ selected: reason === r }}
            testID={`chat-report-${r}`}
            className="flex-row items-center gap-3 rounded-md border border-border p-3">
            <Ionicons
              name={reason === r ? 'radio-button-on' : 'radio-button-off'}
              size={18}
              color={reason === r ? colors.primary : colors.textMuted}
            />
            <Text className="flex-1 text-sm text-text">{copy.report.reasons[r]}</Text>
          </Pressable>
        ))}
        <Input
          label={copy.report.detail}
          value={detail}
          onChangeText={setDetail}
          maxLength={500}
          testID="chat-report-detail"
        />
        {send.isError ? (
          <Text className="text-sm text-error">{errorMessage(send.error)}</Text>
        ) : null}
        <Button
          label={copy.report.send}
          onPress={() => send.mutate()}
          disabled={!reason}
          loading={send.isPending}
          testID="chat-report-send"
        />
      </View>
    </Sheet>
  );
}
