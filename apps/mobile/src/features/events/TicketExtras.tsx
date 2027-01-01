import type { EventTicket } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, DetailRow, Input, ListItem, PriceText, Sheet, Text } from '@/components';
import { Notice, Section } from '@/features/common/query-ui';
import { StarPicker, StarRow } from '@/features/reviews/Stars';
import { errorMessage } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { useJoinEvent } from './join-event';
import { useRefundTicket, useReviewEvent } from './use-events';

const words = copy.ticket;

/** Online events: when the room opens, then one button that goes straight in. */
export function JoinCard({ ticket: t }: { ticket: EventTicket }) {
  const join = useJoinEvent(t.id);
  if (!t.join) return null;
  return (
    <View className="gap-3">
      <Notice
        title={words.online}
        body={t.join.label}
        icon="videocam-outline"
        testID="ticket-join"
      />
      {t.join.open ? (
        <Button
          label={words.join}
          fullWidth
          loading={join.isPending}
          onPress={() => join.mutate()}
          testID="ticket-join-now"
        />
      ) : null}
      {join.isError ? (
        <Text className="text-body-sm text-error" testID="ticket-join-error">
          {errorMessage(join.error)}
        </Text>
      ) : null}
    </View>
  );
}

/** The newest message from the organiser, and the way to all of them. */
export function UpdatesRow({ ticket: t }: { ticket: EventTicket }) {
  if (!t.updates.latest) return null;
  return (
    <Card flush className="px-4">
      <ListItem
        icon="megaphone-outline"
        title={words.updates}
        subtitle={t.updates.latest.message}
        onPress={() =>
          router.push({ pathname: '/events/[id]/updates', params: { id: t.event.id } })
        }
        last
        testID="ticket-updates"
      />
    </Card>
  );
}

/** What the server says about the money, and a refund of the whole order when it allows one. */
export function RefundPart({ ticket: t }: { ticket: EventTicket }) {
  const [open, setOpen] = useState(false);
  const refund = useRefundTicket(t.id);
  const r = t.refund;
  const close = () => {
    setOpen(false);
    refund.reset();
  };
  return (
    <Section title={words.refunds}>
      <Text className="text-body-sm text-text-muted" testID="ticket-refund-label">
        {r.label}
      </Text>
      {r.allowed ? (
        <Button
          label={words.refund}
          variant="secondary"
          fullWidth
          onPress={() => setOpen(true)}
          testID="ticket-refund"
        />
      ) : null}
      <Sheet visible={open} onClose={close} title={words.refundTitle} testID="ticket-refund-sheet">
        <View className="gap-4 pb-2">
          {r.amount ? (
            <DetailRow label={words.amount} strong>
              <PriceText amountKobo={r.amount.amountKobo} testID="ticket-refund-amount" />
            </DetailRow>
          ) : null}
          {r.destination ? (
            <Text className="text-body text-text">{words.refundTo(r.destination)}</Text>
          ) : null}
          {r.ticketsLabel ? (
            <Notice body={r.ticketsLabel} icon="ticket-outline" testID="ticket-refund-all" />
          ) : null}
          {refund.isError ? (
            <Text className="text-body-sm text-error" testID="ticket-refund-error">
              {errorMessage(refund.error)}
            </Text>
          ) : null}
          <Button
            label={words.refundConfirm}
            fullWidth
            loading={refund.isPending}
            onPress={() =>
              refund.mutate(undefined, {
                onSuccess: () => {
                  close();
                  haptics.success();
                  toast.show(words.refunded, 'success');
                },
              })
            }
            testID="ticket-refund-confirm"
          />
          <Button
            label={words.refundKeep}
            variant="ghost"
            fullWidth
            disabled={refund.isPending}
            onPress={close}
            testID="ticket-refund-keep"
          />
        </View>
      </Sheet>
    </Section>
  );
}

/** After an event: something was wrong (the F8 report), or the request that's already open. */
export function ProblemRow({ ticket: t }: { ticket: EventTicket }) {
  const p = t.problem;
  const go = p.disputeId
    ? () => router.push({ pathname: '/disputes/[id]', params: { id: p.disputeId! } })
    : p.allowed && p.orderId
      ? () => router.push({ pathname: '/orders/[id]/report', params: { id: p.orderId! } })
      : null;
  if (!go) return null;
  return (
    <Card flush className="px-4">
      <ListItem
        icon="alert-circle-outline"
        title={p.disputeId ? words.seeProblem : words.problem}
        subtitle={p.label ?? undefined}
        fullText
        onPress={go}
        last
        testID="ticket-problem"
      />
    </Card>
  );
}

/** For guests who were there: stars and a few words, which they can change for a while. */
export function ReviewPart({ ticket: t }: { ticket: EventTicket }) {
  const mine = t.review.mine;
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState<number | null>(mine?.rating ?? null);
  const [comment, setComment] = useState(mine?.comment ?? '');
  const send = useReviewEvent(t.id, t.event.id);
  if (!t.review.allowed && !mine) return null;
  const close = () => {
    setOpen(false);
    send.reset();
  };
  return (
    <Card className="gap-3" testID="ticket-review">
      <Text accessibilityRole="header" variant="label" className="text-text">
        {mine ? words.reviewMine : copy.review.title}
      </Text>
      {mine ? <StarRow rating={mine.rating} size={18} testID="ticket-review-stars" /> : null}
      {mine?.comment ? <Text className="text-body-sm text-text">{mine.comment}</Text> : null}
      {t.review.label ? (
        <Text className="text-body-sm text-text-muted">{t.review.label}</Text>
      ) : null}
      {t.review.allowed ? (
        <Button
          label={mine ? words.reviewChange : words.review}
          variant="secondary"
          fullWidth
          onPress={() => setOpen(true)}
          testID="ticket-review-open"
        />
      ) : null}
      <Sheet visible={open} onClose={close} title={copy.review.title} testID="ticket-review-sheet">
        <View className="gap-4 pb-2">
          <StarPicker value={rating} onChange={setRating} testID="event-stars" />
          <Input
            label={copy.review.comment}
            value={comment}
            onChangeText={setComment}
            multiline
            testID="event-review-comment"
          />
          <Text className="text-caption text-text-muted">{copy.review.public}</Text>
          {send.isError ? (
            <Text className="text-body-sm text-error" testID="event-review-error">
              {errorMessage(send.error)}
            </Text>
          ) : null}
          <Button
            label={copy.review.send}
            fullWidth
            disabled={rating === null}
            loading={send.isPending}
            onPress={() =>
              send.mutate(
                { rating: rating!, comment: comment.trim() || null },
                {
                  onSuccess: () => {
                    close();
                    haptics.success();
                    toast.show(copy.review.thanks, 'success');
                  },
                },
              )
            }
            testID="event-review-send"
          />
        </View>
      </Sheet>
    </Card>
  );
}
