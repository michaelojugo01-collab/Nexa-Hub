import type { ReportReason } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { Amount } from '@/features/earnings/Amount';
import { ItemHeader } from '@/features/library/ItemHeader';
import { api } from '@/lib/api/client';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { dateTime } from '@/features/checkout/order-ui';

import { copy } from './copy';
import { useReceivedTip } from './use-tips';

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'offensive', label: 'Offensive' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'spam', label: 'Spam' },
  { value: 'scam', label: 'Scam' },
  { value: 'other', label: 'Something else' },
];

/**
 * /seller/tips/[id] (R1): one tip received, from the "New tip" notification or earnings.
 * Amount, fee and what the seller receives are the server's; the message can be reported.
 */
export function ReceivedTipScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const tip = useReceivedTip(id);
  const [reporting, setReporting] = useState(false);
  const t = tip.data;

  let body;
  if (tip.isPending) {
    body = (
      <View className="gap-4" testID="received-tip-loading">
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-24 w-full rounded-lg" />
      </View>
    );
  } else if (!t) {
    body =
      errorCode(tip.error) === 'NOT_FOUND' ? (
        <EmptyState
          icon="heart-outline"
          title={copy.received.notFound}
          testID="received-tip-missing"
        />
      ) : (
        <ErrorState
          variant={isOfflineError(tip.error) ? 'offline' : 'error'}
          message={errorMessage(tip.error)}
          onRetry={() => void tip.refetch()}
          retrying={tip.isFetching}
          testID="received-tip-error"
        />
      );
  } else {
    body = (
      <View className="gap-4">
        <Card className="gap-3">
          <View className="flex-row items-start justify-between gap-3">
            <Text variant="heading" className="flex-1 text-text" testID="received-tip-from">
              {copy.received.from(t.supporterName)}
            </Text>
            {t.status === 'refunded' ? (
              <Badge label={copy.received.refunded} variant="neutral" icon="arrow-undo" />
            ) : (
              <Badge
                label={copy.received.visibility[t.visibility]}
                variant="neutral"
                icon={t.visibility === 'public' ? 'eye-outline' : 'eye-off-outline'}
              />
            )}
          </View>
          <Text className="text-caption text-text-muted">{dateTime(t.createdAt)}</Text>
          <Row label={copy.received.amount}>
            <Amount value={t.amount} testID="received-tip-amount" />
          </Row>
          <Row label={copy.received.fee}>
            <Amount value={t.fee} size="sm" tone="muted" testID="received-tip-fee" />
          </Row>
          <Text className="text-caption text-text-muted">{t.feeLabel}</Text>
          <Row label={copy.received.net}>
            <Amount value={t.net} testID="received-tip-net" />
          </Row>
        </Card>
        <Card className="gap-2" testID="received-tip-message">
          <Text variant="overline" className="text-text-muted">
            {copy.received.message}
          </Text>
          <Text className="text-body text-text">
            {t.messageHidden ? copy.received.hidden : (t.message ?? copy.received.noMessage)}
          </Text>
          {t.report ? (
            <Text className="text-caption text-text-muted" testID="received-tip-reported">
              {copy.received.reported}
            </Text>
          ) : t.message && !t.messageHidden ? (
            <Button
              label={copy.received.report}
              variant="ghost"
              size="sm"
              onPress={() => setReporting(true)}
              testID="received-tip-report"
            />
          ) : null}
        </Card>
      </View>
    );
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        t?.earningsEntryId ? (
          <Button
            label={copy.received.earnings}
            variant="secondary"
            onPress={() => router.push(`/seller/earnings/${t.earningsEntryId}`)}
            fullWidth
            testID="received-tip-earnings"
          />
        ) : undefined
      }
      testID="received-tip">
      <ItemHeader title={copy.received.title} testID="received-tip-header" />
      <View className="px-5 py-4">{body}</View>
      <ReportTipSheet tipId={id} visible={reporting} onClose={() => setReporting(false)} />
    </Screen>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="text-body-sm text-text-muted">{label}</Text>
      {children}
    </View>
  );
}

function ReportTipSheet({
  tipId,
  visible,
  onClose,
}: {
  tipId: string;
  visible: boolean;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const send = useMutation({
    mutationFn: () => api.createReport({ target: { type: 'tip', id: tipId }, reason: reason! }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.receivedTip(tipId) });
      onClose();
    },
  });
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={copy.received.report}
      testID="report-tip-sheet">
      <View className="gap-4 pb-2">
        <View className="flex-row flex-wrap gap-2">
          {REASONS.map((r) => (
            <Chip
              key={r.value}
              label={r.label}
              selected={reason === r.value}
              onPress={() => setReason(r.value)}
              testID={`report-tip-reason-${r.value}`}
            />
          ))}
        </View>
        {send.error ? (
          <Text className="text-body-sm text-error">{errorMessage(send.error)}</Text>
        ) : null}
        <Button
          label="Send report"
          onPress={() => send.mutate()}
          disabled={!reason || send.isPending}
          loading={send.isPending}
          fullWidth
          testID="report-tip-send"
        />
      </View>
    </Sheet>
  );
}
