import type { Dispute } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  ErrorState,
  PriceText,
  RefreshControl,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { copy } from './copy';
import { dayWords, deadlineWords, statusVariant } from './dispute-ui';
import { NoteSheet, type NoteMode } from './NoteSheet';
import { SellerActions } from './SellerActions';
import { Timeline } from './Timeline';
import { applyDispute, useDispute } from './use-disputes';

/**
 * /disputes/[id] — one refund request or bank dispute, for the buyer or the seller (the server
 * says which, and what the viewer may do). One sentence on where it stands, what happens
 * next, the outcome, the actions the server allows, and the timeline. No chat.
 */
export function DisputeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useDispute(id);
  const [note, setNote] = useState<NoteMode | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const cancel = useMutation({
    mutationFn: () => api.cancelDispute(id),
    onSuccess: (d) => {
      applyDispute(d);
      setConfirmCancel(false);
    },
  });

  const d = query.data;
  if (!d) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="dispute-screen">
        <ItemHeader title={copy.status.title} testID="dispute-header" />
        {query.isPending ? (
          <View className="gap-3 px-5 py-4" testID="dispute-loading">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </View>
        ) : (
          <ErrorState
            variant={isOfflineError(query.error) ? 'offline' : 'error'}
            message={isOfflineError(query.error) ? undefined : errorMessage(query.error)}
            onRetry={() => void query.refetch()}
            retrying={query.isRefetching}
            testID="dispute-error"
          />
        )}
      </Screen>
    );
  }

  const seller = d.viewerRole === 'seller';
  const deadline = d.respondBy ? deadlineWords(d.respondBy) : null;
  const now = (seller ? copy.status.sellerNow : copy.status.buyerNow)[d.status](deadline);
  const service = d.orderType === 'service';
  const next =
    (service ? (seller ? copy.service.sellerNext : copy.service.buyerNext)[d.status] : undefined) ??
    (seller ? copy.status.sellerNext : copy.status.buyerNext)[d.status];
  const title =
    d.kind === 'chargeback'
      ? copy.status.chargebackTitle
      : seller
        ? copy.status.sellerTitle
        : copy.status.title;

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="dispute-screen">
      <ItemHeader title={title} subtitle={d.item.title} testID="dispute-header" />
      <ScrollView
        contentContainerClassName="gap-4 px-5 pt-4 pb-10"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await query.refetch();
              setRefreshing(false);
            }}
          />
        }>
        {query.isError ? (
          <Text className="text-xs text-text-muted" testID="dispute-stale">
            {copy.status.stale}
          </Text>
        ) : null}

        <Card className="gap-2" testID="dispute-status">
          <Badge
            label={copy.status.labels[d.status]}
            variant={statusVariant[d.status]}
            testID="dispute-status-chip"
          />
          <Text className="text-lg font-display text-text" testID="dispute-now">
            {now}
          </Text>
          <Text className="text-xs font-display uppercase text-text-muted">
            {copy.status.whatNext}
          </Text>
          <Text className="text-sm text-text" testID="dispute-next">
            {next}
          </Text>
          {d.escalateUntil && d.canEscalate ? (
            <Text className="text-xs text-text-muted" testID="dispute-escalate-until">
              {copy.status.escalateUntil(dayWords(d.escalateUntil))}
            </Text>
          ) : null}
        </Card>

        <Outcome d={d} />

        {d.declineReason ? (
          <Quote
            label={copy.status.declinedReason}
            text={d.declineReason}
            testID="dispute-decline-reason"
          />
        ) : null}
        {d.decisionNote ? (
          <Quote
            label={copy.status.decisionNote}
            text={d.decisionNote}
            testID="dispute-decision-note"
          />
        ) : null}

        {seller ? <SellerActions dispute={d} /> : null}

        {!seller && d.canEscalate ? (
          <Button
            label={copy.status.escalate}
            onPress={() => setNote('escalate')}
            testID="dispute-escalate"
          />
        ) : null}

        {d.canAddNote ? (
          <View className="flex-row gap-2">
            <Button
              label={copy.status.addNote}
              variant="secondary"
              className="flex-1"
              onPress={() => setNote('note')}
              testID="dispute-add-note"
            />
            <Button
              label={copy.status.addPhotos}
              variant="secondary"
              className="flex-1"
              onPress={() => setNote('photos')}
              testID="dispute-add-photos"
            />
          </View>
        ) : null}

        <Card className="gap-2" testID="dispute-order">
          <Text className="text-base font-display text-text">{d.item.title}</Text>
          <Text className="text-sm text-text-muted">{d.item.store.name}</Text>
          <Fact label={copy.status.ordered}>
            <Text className="text-sm text-text">{dayWords(d.orderedAt)}</Text>
          </Fact>
          <Fact label={copy.outcome.amount}>
            <PriceText amountKobo={d.price.amountKobo} testID="dispute-price" />
          </Fact>
          {d.reason ? (
            <Fact label={copy.status.reason}>
              <Text className="text-sm text-text" testID="dispute-reason">
                {copy.reasons[d.reason]}
              </Text>
            </Fact>
          ) : null}
          {d.details ? <Text className="text-sm text-text">{d.details}</Text> : null}
          {!seller || service ? (
            <Button
              label={copy.status.seeOrder}
              variant="ghost"
              size="sm"
              onPress={() =>
                router.push(
                  seller
                    ? { pathname: '/seller/services/[id]', params: { id: d.orderId } }
                    : `/orders/${d.orderId}`,
                )
              }
              testID="dispute-see-order"
            />
          ) : null}
        </Card>

        <View className="gap-2">
          <Text
            accessibilityRole="header"
            className="font-display text-overline uppercase text-text-muted">
            {copy.status.timeline}
          </Text>
          <Timeline events={d.timeline} viewer={d.viewerRole} testID="dispute-timeline" />
        </View>

        {d.canCancel ? (
          <Button
            label={copy.status.cancel}
            variant="ghost"
            onPress={() => setConfirmCancel(true)}
            testID="dispute-cancel"
          />
        ) : null}
      </ScrollView>

      <NoteSheet dispute={d} mode={note} onClose={() => setNote(null)} />
      <Sheet
        visible={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title={copy.status.cancelTitle}
        testID="dispute-cancel-sheet">
        <View className="gap-3 pb-2">
          <Text className="text-sm text-text">
            {service ? copy.service.cancelBody : copy.status.cancelBody}
          </Text>
          {cancel.isError ? (
            <Text className="text-sm text-error">{errorMessage(cancel.error)}</Text>
          ) : null}
          <Button
            label={copy.status.cancelYes}
            variant="primary"
            onPress={() => cancel.mutate()}
            loading={cancel.isPending}
            testID="dispute-cancel-confirm"
          />
          <Button
            label={copy.status.cancelNo}
            variant="ghost"
            onPress={() => setConfirmCancel(false)}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

/** Refunded (amount, where to, how long), or refund delayed (we're retrying). */
function Outcome({ d }: { d: Dispute }) {
  const r = d.refund;
  if (!r) return null;
  if (r.status === 'failed') {
    return (
      <Card className="gap-1 bg-error-bg" testID="dispute-refund-failed">
        <Text className="text-base font-display text-text">{copy.outcome.failedTitle}</Text>
        {r.failureMessage ? <Text className="text-sm text-text">{r.failureMessage}</Text> : null}
        <Text className="text-xs text-text-muted">{copy.outcome.retrying}</Text>
      </Card>
    );
  }
  if (r.status !== 'succeeded') return null;
  return (
    <Card className="gap-2 bg-success-bg" testID="dispute-refunded">
      <Text className="text-base font-display text-text">{copy.outcome.refundedTitle}</Text>
      <Fact label={copy.outcome.amount}>
        <PriceText amountKobo={r.amount.amountKobo} testID="dispute-refund-amount" />
      </Fact>
      <Fact label={copy.outcome.to}>
        <Text className="text-sm text-text" testID="dispute-refund-destination">
          {r.destination}
        </Text>
      </Fact>
      {r.timingNote ? (
        <Text className="text-xs text-text-muted" testID="dispute-refund-timing">
          {r.timingNote}
        </Text>
      ) : null}
    </Card>
  );
}

function Quote({ label, text, testID }: { label: string; text: string; testID: string }) {
  return (
    <Card className="gap-1" testID={testID}>
      <Text className="text-xs font-display uppercase text-text-muted">{label}</Text>
      <Text className="text-sm text-text">{text}</Text>
    </Card>
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="text-sm text-text-muted">{label}</Text>
      <View className="flex-shrink items-end">{children}</View>
    </View>
  );
}
