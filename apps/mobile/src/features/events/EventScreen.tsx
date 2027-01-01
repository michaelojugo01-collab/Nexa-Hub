import type { EventTicketType, HostedEvent } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Avatar,
  Badge,
  Button,
  Card,
  IconButton,
  ListItem,
  Screen,
  ScreenHeader,
  Sheet,
  Text,
} from '@/components';
import { Loaded, Notice, Section } from '@/features/common/query-ui';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { openExternal } from '@/lib/open-external';
import { shareLink } from '@/lib/share';
import { toast } from '@/stores/toast-store';

import { shareCalendarFile } from './share-file';
import { copy } from './copy';
import { EventBadge, EventCover, placeIcon } from './event-ui';
import { useEvent, useSignedIn } from './use-events';

const words = copy.event;
/** Long texts open with "Read more". */
const SHORT = 260;

function About({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > SHORT;
  return (
    <Section title={words.about}>
      <Text
        className="text-body text-text"
        numberOfLines={long && !open ? 5 : undefined}
        testID="event-description">
        {text}
      </Text>
      {long ? (
        <Button
          label={open ? words.less : words.more}
          variant="ghost"
          size="sm"
          className="self-start"
          onPress={() => setOpen(!open)}
          testID="event-read-more"
        />
      ) : null}
    </Section>
  );
}

/** One kind of ticket: what it costs (and the normal price beside an early bird), what's in it. */
function TicketTypeCard({ type: t }: { type: EventTicketType }) {
  return (
    <Card className="gap-2" testID={`ticket-type-${t.id}`}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-0.5">
          <Text variant="label" className="text-text">
            {t.name}
          </Text>
          {t.seatsLabel ? (
            <Text className="text-caption text-text-muted">{t.seatsLabel}</Text>
          ) : null}
        </View>
        <Text variant="label" className="text-text" testID={`ticket-type-${t.id}-price`}>
          {t.priceLabel}
        </Text>
      </View>
      {t.earlyBirdLabel ? (
        <Text className="text-body-sm text-text" testID={`ticket-type-${t.id}-early`}>
          {t.earlyBirdLabel}
        </Text>
      ) : null}
      {t.description ? <Text className="text-body-sm text-text-muted">{t.description}</Text> : null}
      {t.perks.map((p) => (
        <Text key={p} className="text-body-sm text-text-muted">
          • {p}
        </Text>
      ))}
      {t.availabilityLabel ? (
        <Badge
          label={t.availabilityLabel}
          variant={t.availability === 'few_left' ? 'warning' : 'neutral'}
          icon={t.availability === 'few_left' ? 'flame' : 'lock-closed'}
          className="self-start"
          testID={`ticket-type-${t.id}-availability`}
        />
      ) : null}
    </Card>
  );
}

function CalendarSheet({
  event: e,
  visible,
  onClose,
}: {
  event: HostedEvent;
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={words.calendarTitle} testID="event-calendar">
      <ListItem
        icon="logo-google"
        title={words.googleCalendar}
        onPress={() => {
          onClose();
          void openExternal(e.calendar.googleUrl);
        }}
        testID="event-calendar-google"
      />
      <ListItem
        icon="calendar-outline"
        title={words.otherCalendar}
        onPress={() => {
          onClose();
          shareCalendarFile(e.calendar)
            .then((ok) => ok || toast.show(words.calendarFailed, 'error'))
            .catch(() => toast.show(words.calendarFailed, 'error'));
        }}
        last
        testID="event-calendar-file"
      />
    </Sheet>
  );
}

function share(e: HostedEvent) {
  const line = words.shareMessage(e.title, e.whenLabel);
  shareLink({ url: e.shareUrl, message: `${line}: ${e.shareUrl}`, iosMessage: line }).catch(() =>
    toast.show(words.shareFailed, 'error'),
  );
}

function EventView({ event: e }: { event: HostedEvent }) {
  const signedIn = useSignedIn();
  const [calendar, setCalendar] = useState(false);
  const path = `/events/${e.id}/tickets` as const;
  const buy = () => (signedIn ? router.push(path) : promptSignUp('ticket', path));
  const venue = e.venue;
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="event-screen"
      footer={
        <View className="gap-2">
          {e.canBuy ? (
            <View className="flex-row items-center gap-4">
              <Text variant="label" className="flex-1 text-text" testID="event-price">
                {e.priceLabel}
              </Text>
              <Button label={words.getTickets} onPress={buy} testID="event-get-tickets" />
            </View>
          ) : e.buyBlock ? (
            <Text className="text-center text-body-sm text-text" testID="event-buy-block">
              {e.buyBlock.message}
            </Text>
          ) : null}
        </View>
      }>
      <ScreenHeader
        fallback="/events"
        testID="event-header"
        right={
          <IconButton
            icon="share-outline"
            accessibilityLabel={words.share}
            onPress={() => share(e)}
            className="-mr-3"
            testID="event-share"
          />
        }
      />
      <EventCover uri={e.coverUrl} className="aspect-4/3 w-full" />
      <View className="gap-6 px-5 py-5">
        <View className="gap-3">
          <View className="flex-row flex-wrap items-center gap-2">
            <Badge label={e.category.label} />
            <EventBadge event={e} testID="event-badge" />
            {e.ageNote ? <Badge label={`${e.minimumAge}+`} testID="event-age" /> : null}
            {e.campus ? <Badge label={e.campus.shortName} icon="school" /> : null}
          </View>
          <Text
            accessibilityRole="header"
            className="font-display text-title text-text"
            testID="event-title">
            {e.title}
          </Text>
        </View>
        {e.notice ? (
          <Notice
            title={e.notice.title}
            body={e.notice.message}
            icon="alert-circle-outline"
            testID="event-notice"
          />
        ) : null}
        {e.myTickets > 0 ? (
          <Card flush className="px-4">
            <ListItem
              icon="ticket-outline"
              title={words.mine(e.myTickets)}
              subtitle={words.seeMine}
              onPress={() => router.push('/tickets')}
              last
              testID="event-my-tickets"
            />
          </Card>
        ) : null}
        {e.isOrganiser ? (
          <Button
            label={words.manage}
            variant="secondary"
            fullWidth
            onPress={() =>
              router.push({ pathname: '/seller/events/[id]', params: { id: e.id } } as never)
            }
            testID="event-manage"
          />
        ) : null}
        <Card flush className="px-4">
          <ListItem
            icon="calendar-outline"
            title={e.whenLabel}
            subtitle={e.doorsLabel ?? undefined}
            testID="event-when"
          />
          <ListItem
            icon={placeIcon(e.kind)}
            title={venue ? venue.name : words.online}
            subtitle={venue?.fullAddress ?? e.online?.note ?? undefined}
            fullText
            last
            testID="event-where"
          />
        </Card>
        <View className="flex-row flex-wrap gap-2">
          <Button
            label={words.addToCalendar}
            variant="secondary"
            size="sm"
            onPress={() => setCalendar(true)}
            testID="event-add-calendar"
          />
          {venue ? (
            <Button
              label={words.directions}
              variant="secondary"
              size="sm"
              onPress={() => void openExternal(venue.mapUrl)}
              testID="event-directions"
            />
          ) : null}
        </View>
        <About text={e.description} />
        {e.lineup.length ? (
          <Section title={words.lineup}>
            {e.lineup.map((p) => (
              <View key={`${p.name}-${p.role}`} className="flex-row items-center gap-3">
                <Avatar name={p.name} size="sm" />
                <View className="flex-1">
                  <Text className="text-body text-text">{p.name}</Text>
                  {p.role ? <Text className="text-caption text-text-muted">{p.role}</Text> : null}
                </View>
              </View>
            ))}
          </Section>
        ) : null}
        {e.gallery.length ? (
          <Section title={words.photos}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View className="flex-row gap-2">
                {e.gallery.map((uri, i) => (
                  <Image
                    key={uri}
                    source={{ uri }}
                    contentFit="cover"
                    accessibilityLabel={words.photo(i + 1)}
                    className="h-40 w-40 rounded-md bg-surface-muted"
                  />
                ))}
              </View>
            </ScrollView>
          </Section>
        ) : null}
        <Section title={words.tickets}>
          {e.ticketTypes.map((t) => (
            <TicketTypeCard key={t.id} type={t} />
          ))}
          {e.ageNote ? (
            <Notice body={e.ageNote} icon="id-card-outline" testID="event-age-note" />
          ) : null}
        </Section>
        <Section title={words.refunds}>
          <Text variant="label" className="text-text" testID="event-refund-policy">
            {e.refundPolicy.label}
          </Text>
          <Text className="text-body-sm text-text-muted">{e.refundPolicy.description}</Text>
        </Section>
        {e.transferRule ? (
          <Section title={words.transfers}>
            <Text className="text-body-sm text-text-muted" testID="event-transfer-rule">
              {e.transferRule.label}
            </Text>
          </Section>
        ) : null}
        <Section title={words.organiser}>
          <View className="flex-row items-center gap-3" testID="event-organiser">
            <Avatar name={e.organiser.name} uri={e.organiser.avatarUrl} size="md" />
            <View className="flex-1 gap-1">
              <Text variant="label" className="text-text">
                {e.organiser.name}
              </Text>
              {e.organiser.eventsLine ? (
                <Text className="text-caption text-text-muted">{e.organiser.eventsLine}</Text>
              ) : null}
            </View>
            {e.organiser.verified ? <Badge label={words.verified} icon="checkmark-circle" /> : null}
          </View>
          {e.organiser.ratingLabel ? (
            <Card flush className="px-4">
              <ListItem
                icon="star-outline"
                title={e.organiser.ratingLabel}
                subtitle={copy.review.see}
                onPress={() =>
                  router.push({ pathname: '/events/[id]/reviews', params: { id: e.id } })
                }
                last
                testID="event-rating"
              />
            </Card>
          ) : null}
          {e.organiser.storeSlug ? (
            <Button
              label={words.seeStore}
              variant="secondary"
              size="sm"
              className="self-start"
              onPress={() =>
                router.push({
                  pathname: '/store/[slug]',
                  params: { slug: e.organiser.storeSlug! },
                })
              }
              testID="event-store"
            />
          ) : null}
        </Section>
      </View>
      <CalendarSheet event={e} visible={calendar} onClose={() => setCalendar(false)} />
    </Screen>
  );
}

/** /events/[id] (R15): the public page in the app. The join link is never part of it. */
export function EventScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const event = useEvent(id);
  if (event.data) return <EventView event={event.data} />;
  return (
    <Screen padded={false} testID="event-screen">
      <ScreenHeader fallback="/events" testID="event-header" />
      <View className="px-5">
        <Loaded query={event} testID="event">
          {() => null}
        </Loaded>
      </View>
    </Screen>
  );
}
