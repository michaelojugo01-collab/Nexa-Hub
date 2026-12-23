import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useRule } from '@/features/guidance/use-explainers';
import { Button, ErrorState, Input, Screen, Skeleton, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { useOrder } from '@/features/checkout/use-orders';
import { EvidencePicker } from '@/features/disputes/EvidencePicker';
import { useEvidence } from '@/features/disputes/use-evidence';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';
import type { ReturnReason } from '@nexa/api-contract';

import { ChoiceRow } from './ChoiceRow';
import { checkoutCopy as words } from './copy';
import { RETURN_REASONS } from './returns-ui';
import { useRequestReturn } from './use-physical-returns';

/**
 * /orders/[id]/return (R5 Part B): what's wrong, 1–5 photos (the F8 evidence uploader), an
 * optional note, then Send. Whether a return is allowed is the server's (`can.requestReturn`);
 * a refusal (e.g. the window closed) shows the server's words on this screen.
 */
export function ReturnRequestScreen() {
  const answer = useRule('seller_answer');
  const { id } = useLocalSearchParams<{ id: string }>();
  const online = useOnline();
  const order = useOrder(id);
  const evidence = useEvidence();
  const request = useRequestReturn(id);
  const [reason, setReason] = useState<ReturnReason | null>(null);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const header = <ItemHeader title={words.returnScreenTitle} testID="return-request-header" />;

  if (!order.data) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="return-request">
        {header}
        {order.isPending ? (
          <View className="gap-3 px-5 py-4" testID="return-request-loading">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-24 w-full" />
          </View>
        ) : (
          <ErrorState
            error={order.error}
            variant={online ? undefined : 'offline'}
            message={isOfflineError(order.error) ? undefined : errorMessage(order.error)}
            onRetry={() => void order.refetch()}
            testID="return-request-error"
          />
        )}
      </Screen>
    );
  }

  function send() {
    setProblem(null);
    if (!reason) return setProblem(words.returnNeedsReason);
    if (evidence.busy) return setProblem(words.returnUploading);
    if (evidence.ids.length === 0) return setProblem(words.returnNeedsPhoto);
    request.mutate(
      { reason, note: note.trim() || null, photoUploadIds: evidence.ids },
      {
        onSuccess: () => {
          evidence.clear();
          haptics.success();
          toast.show([words.returnSent, answer].filter(Boolean).join(' '), 'success');
          router.back();
        },
        onError: (e) => {
          haptics.error();
          setProblem(errorMessage(e));
        },
      },
    );
  }

  return (
    <Screen
      padded={false}
      scroll
      edges={['top', 'bottom']}
      testID="return-request"
      footer={
        <Button
          label={words.returnSend}
          fullWidth
          loading={request.isPending}
          onPress={send}
          testID="return-request-send"
        />
      }>
      {header}
      <View className="gap-6 px-5 pb-6">
        <View className="gap-3">
          <Text accessibilityRole="header" className="font-display text-subheading text-text">
            {words.returnWhy}
          </Text>
          <View className="gap-2" accessibilityRole="radiogroup">
            {RETURN_REASONS.map((r) => (
              <ChoiceRow
                key={r.key}
                title={r.label}
                detail={r.detail}
                selected={reason === r.key}
                onPress={() => setReason(r.key)}
                testID={`return-reason-${r.key}`}
              />
            ))}
          </View>
        </View>
        <View className="gap-2">
          <EvidencePicker evidence={evidence} label={words.returnPhotos} testID="return-photos" />
          <Text className="text-body-sm text-text-muted">{words.returnPhotosHelp}</Text>
          {evidence.pickError ? <InlineNotice tone="error" message={evidence.pickError} /> : null}
        </View>
        <Input
          label={words.returnNote}
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={500}
          testID="return-note"
        />
        {problem ? (
          <InlineNotice tone="error" message={problem} testID="return-request-problem" />
        ) : null}
      </View>
    </Screen>
  );
}
