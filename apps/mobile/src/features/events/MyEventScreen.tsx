import type { MyEvent } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  DetailRow,
  ListGroup,
  ListItem,
  ProgressBar,
  Screen,
  ScreenHeader,
  Sheet,
  Text,
} from '@/components';
import { Loaded, Notice, Section } from '@/features/common/query-ui';
import { Amount } from '@/features/earnings/Amount';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { errorMessage } from '@/lib/api/error-message';
import { shareLink } from '@/lib/share';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { dateTimeLabel } from './DateTimeField';
import { EventCover, IconLine, openEvent, placeIcon } from './event-ui';
import { MyEventBadge } from './MyEventsScreen';
import { ownerCopy } from './owner-copy';
import { useDoorEvents } from './use-door-events';
import { useDeleteEvent, useEventSales, useMyEvent } from './use-my-events';

const words = ownerCopy.event;
type Page =
  'guests' | 'messages' | 'money' | 'helpers' | 'promo-codes' | 'details' | 'date' | 'cancel';

/** What sold and what it brings, every figure as the server sent it. */
function Sales({ sales: s }: { sales: NonNullable<MyEvent['sales']> }) {
  return (
    <Section title={words.sales}>
      <Card className="gap-4" testID="my-event-sales">
        <View className="gap-1.5">
          <Text variant="label" className="text-text" testID="my-event-sold">
            {s.label}
          </Text>
          <ProgressBar percent={s.percent} label={s.label} testID="my-event-sold-bar" />
        </View>
        {s.tiers.map((t) => (
          <DetailRow key={t.ticketTypeId} label={t.name}>
            <Text className="text-body-sm text-text">{t.label}</Text>
          </DetailRow>
        ))}
        <DetailRow label={words.gross}>
          <Amount value={s.gross} testID="my-event-gross" />
        </DetailRow>
        <DetailRow label={words.fee}>
          <Amount value={s.fee} testID="my-event-fee" />
        </DetailRow>
        <DetailRow label={words.net} strong>
          <Amount value={s.net} testID="my-event-net" />
        </DetailRow>
        <Text className="text-caption text-text-muted" testID="my-event-held">
          {s.heldNote}
        </Text>
      </Card>
    </Section>
  );
}

function Details({ event: e }: { event: MyEvent }) {
  const sales = useEventSales(e);
  const remove = useDeleteEvent(e.id);
  const [deleting, setDeleting] = useState(false);
  const cover = e.images.find((i) => i.kind === 'cover')?.url ?? null;
  const title = e.input.title || ownerCopy.list.untitled;
  const p = e.preview;
  const open = p && !['draft', 'in_review', 'rejected'].includes(e.state) ? p : null;
  const door = useDoorEvents(e.can.checkIn).data?.data.find((d) => d.id === e.id);
  const at = (page: Page) =>
    router.push({ pathname: `/seller/events/[id]/${page}`, params: { id: e.id } } as never);
  const check = () => router.push({ pathname: '/tickets/door/[id]', params: { id: e.id } });
  const run = (action: 'pause' | 'resume', done: string) =>
    sales.mutate(action, {
      onSuccess: () => toast.show(done, 'success'),
      onError: (error) => toast.show(errorMessage(error), 'error'),
    });
  const share = () => {
    if (!open) return;
    const line = copy.event.shareMessage(open.title, open.whenLabel);
    shareLink({
      url: open.shareUrl,
      message: `${line}: ${open.shareUrl}`,
      iosMessage: line,
    }).catch(() => toast.show(copy.event.shareFailed, 'error'));
  };
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="my-event-screen"
      footer={
        e.can.edit ? (
          <Button
            label={words.edit}
            fullWidth
            onPress={() =>
              router.push({ pathname: '/seller/events/[id]/edit', params: { id: e.id } })
            }
            testID="my-event-edit"
          />
        ) : door?.open ? (
          <Button label={words.checkIn} fullWidth onPress={check} testID="my-event-door" />
        ) : open && e.state !== 'cancelled' ? (
          <Button label={words.share} fullWidth onPress={share} testID="my-event-share" />
        ) : undefined
      }>
      <ScreenHeader title={words.title} fallback="/seller/events" testID="my-event-header" />
      <View className="gap-6 px-5 py-4">
        {cover ? <EventCover uri={cover} className="aspect-4/3 w-full rounded-lg" /> : null}
        <View className="items-start gap-2">
          <MyEventBadge state={e.state} label={e.stateLabel} testID="my-event-state" />
          <Text accessibilityRole="header" className="font-display text-title text-text">
            {title}
          </Text>
          <Text className="text-body text-text-muted" testID="my-event-state-line">
            {e.stateLine}
          </Text>
          {e.input.startsAt ? (
            <IconLine icon="calendar-outline" text={dateTimeLabel(e.input.startsAt)} />
          ) : null}
          {p ? <IconLine icon={placeIcon(e.kind)} text={p.place.label} /> : null}
        </View>
        {e.reviewNote ? (
          <Notice
            icon="chatbox-ellipses-outline"
            title={ownerCopy.editor.note}
            body={e.reviewNote}
            testID="my-event-note"
          />
        ) : null}
        {e.pendingChange ? (
          <Notice
            icon="time-outline"
            title={words.change}
            body={[e.pendingChange.title, e.pendingChange.venueLabel, e.pendingChange.label]
              .filter(Boolean)
              .join('\n')}
            testID="my-event-change"
          />
        ) : null}
        {e.sales ? <Sales sales={e.sales} /> : null}
        <ListGroup title={words.runIt} testID="my-event-run">
          {door && !door.open ? (
            <ListItem
              icon="scan-outline"
              title={words.checkIn}
              subtitle={door.label}
              fullText
              onPress={check}
              testID="my-event-check-in"
            />
          ) : null}
          {e.can.attendees ? (
            <ListItem
              icon="people-outline"
              title={words.guests}
              subtitle={words.guestsBody}
              onPress={() => at('guests')}
              testID="my-event-guests"
            />
          ) : null}
          {e.can.sendUpdate ? (
            <ListItem
              icon="megaphone-outline"
              title={words.messages}
              subtitle={words.messagesBody}
              onPress={() => at('messages')}
              testID="my-event-messages"
            />
          ) : null}
          {e.can.money ? (
            <ListItem
              icon="cash-outline"
              title={words.money}
              subtitle={words.moneyBody}
              onPress={() => at('money')}
              testID="my-event-money"
            />
          ) : null}
          {e.can.staff ? (
            <ListItem
              icon="person-add-outline"
              title={words.helpers}
              subtitle={words.helpersBody}
              onPress={() => at('helpers')}
              testID="my-event-helpers"
            />
          ) : null}
          {e.can.promoCodes ? (
            <ListItem
              icon="pricetags-outline"
              title={words.promo}
              subtitle={words.promoBody}
              onPress={() => at('promo-codes')}
              testID="my-event-promo"
            />
          ) : null}
          {e.can.changeDetails ? (
            <ListItem
              icon="create-outline"
              title={words.details}
              subtitle={words.detailsBody}
              onPress={() => at('details')}
              testID="my-event-details"
            />
          ) : null}
          {open ? (
            <ListItem
              icon="eye-outline"
              title={words.view}
              onPress={() => openEvent({ id: e.id })}
              testID="my-event-view"
            />
          ) : null}
        </ListGroup>
        {e.can.setNewDate ? (
          <Button
            label={words.newDate}
            fullWidth
            onPress={() => at('date')}
            testID="my-event-new-date"
          />
        ) : null}
        {e.can.pause ? (
          <Button
            label={words.pause}
            variant="ghost"
            fullWidth
            loading={sales.isPending}
            onPress={() => run('pause', words.paused)}
            testID="my-event-pause"
          />
        ) : null}
        {e.can.resume ? (
          <Button
            label={words.resume}
            variant="secondary"
            fullWidth
            loading={sales.isPending}
            onPress={() => run('resume', words.resumed)}
            testID="my-event-resume"
          />
        ) : null}
        {e.can.postpone ? (
          <Button
            label={words.postpone}
            variant="ghost"
            fullWidth
            onPress={() => at('date')}
            testID="my-event-postpone"
          />
        ) : null}
        {e.can.cancel ? (
          <Button
            label={words.cancel}
            variant="ghost"
            fullWidth
            onPress={() => at('cancel')}
            testID="my-event-cancel"
          />
        ) : null}
        {e.can.delete ? (
          <Button
            label={words.delete}
            variant="ghost"
            fullWidth
            onPress={() => setDeleting(true)}
            testID="my-event-delete"
          />
        ) : null}
      </View>
      <Sheet
        visible={deleting}
        onClose={() => setDeleting(false)}
        title={words.deleteTitle}
        testID="my-event-delete-sheet">
        <View className="gap-3">
          <Text className="text-body text-text">{words.deleteBody}</Text>
          {remove.isError ? (
            <Text className="text-body-sm text-error">{errorMessage(remove.error)}</Text>
          ) : null}
          <Button
            label={words.deleteConfirm}
            fullWidth
            loading={remove.isPending}
            onPress={() =>
              remove.mutate(undefined, {
                onSuccess: () => {
                  setDeleting(false);
                  toast.show(words.deleted, 'success');
                  router.dismissTo('/seller/events');
                },
              })
            }
            testID="my-event-delete-confirm"
          />
          <Button
            label={words.keep}
            variant="ghost"
            fullWidth
            onPress={() => setDeleting(false)}
            testID="my-event-delete-keep"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

/** /seller/events/[id] (R15): where my event stands, what sold, and what I can do now. */
export function MyEventScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const event = useMyEvent(id);
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);
  if (event.data) return <Details event={event.data} />;
  return (
    <Screen padded={false} testID="my-event-screen">
      <ScreenHeader title={words.title} fallback="/seller/events" testID="my-event-header" />
      <View className="px-5">
        <Loaded query={event} testID="my-event">
          {() => null}
        </Loaded>
      </View>
    </Screen>
  );
}
