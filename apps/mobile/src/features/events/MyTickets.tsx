import type { EventTicketSummary, TicketTransfer } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Card,
  EmptyState,
  ErrorState,
  ListItem,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Skeleton,
  Text,
} from '@/components';
import { PressableScale } from '@/components/internal/PressableScale';
import { PagedList } from '@/features/common/query-ui';
import { isOfflineError } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';

import { copy } from './copy';
import { doorCopy } from './door/copy';
import { EventCover, IconLine, placeIcon, TicketBadge } from './event-ui';
import { useDoorEvents } from './use-door-events';
import { saveForOffline, useMyTickets, useSavedTickets, useTicketTransfers } from './use-events';

const words = copy.tickets;
const openTicket = (id: string) => router.push({ pathname: '/tickets/[id]', params: { id } });
/** How many upcoming tickets are saved for the door when the list loads. */
const SAVE = 20;

function TicketRow({ ticket: t }: { ticket: EventTicketSummary }) {
  const e = t.event;
  const type = [t.ticketTypeName, t.seatLabel].filter(Boolean).join(' · ');
  return (
    <PressableScale
      onPress={() => openTicket(t.id)}
      accessibilityRole="button"
      accessibilityLabel={`${e.title}, ${e.whenLabel}, ${type}, ${t.holderName}, ${t.stateLabel}`}
      className="mx-5 mb-3 flex-row gap-3 rounded-lg border border-border bg-surface p-3"
      testID={`ticket-${t.id}`}>
      <EventCover uri={e.coverUrl} className="h-24 w-24 rounded-md" />
      <View className="flex-1 gap-1">
        <Text variant="label" className="text-text" numberOfLines={2}>
          {e.title}
        </Text>
        <IconLine icon="calendar-outline" text={e.whenLabel} />
        <IconLine icon={placeIcon(e.kind)} text={e.place.label} />
        <IconLine icon="ticket-outline" text={`${type} · ${t.holderName}`} />
        {t.state === 'active' ? null : (
          <View className="flex-row pt-1">
            <TicketBadge state={t.state} label={t.stateLabel} testID={`ticket-${t.id}-state`} />
          </View>
        )}
      </View>
    </PressableScale>
  );
}

function Waiting({ transfers }: { transfers: TicketTransfer[] }) {
  if (!transfers.length) return null;
  return (
    <View className="gap-2 px-5" testID="tickets-waiting">
      <Text accessibilityRole="header" variant="label" className="text-text">
        {words.waiting}
      </Text>
      <Card flush className="px-4">
        {transfers.map((t, i) => (
          <ListItem
            key={t.id}
            icon={t.direction === 'received' ? 'gift-outline' : 'paper-plane-outline'}
            title={t.event.title}
            subtitle={
              t.direction === 'received'
                ? words.waitingBody(t.otherName)
                : words.sentBody(t.otherName)
            }
            onPress={() =>
              router.push({ pathname: '/ticket-transfers/[id]', params: { id: t.id } })
            }
            last={i === transfers.length - 1}
            testID={`transfer-${t.id}`}
          />
        ))}
      </Card>
    </View>
  );
}

/** Someone asked me to check tickets at their event (organisers have it on their own page). */
function Helping() {
  const helping = useDoorEvents().data?.data.some((e) => e.role === 'staff');
  if (!helping) return null;
  return (
    <Card flush className="mx-5 px-4">
      <ListItem
        icon="scan-outline"
        title={doorCopy.list.row}
        subtitle={doorCopy.list.rowBody}
        onPress={() => router.push('/tickets/door')}
        last
        testID="tickets-door"
      />
    </Card>
  );
}

/** Without network: the tickets this phone kept. */
export function SavedTickets() {
  const saved = useSavedTickets(true);
  if (saved.isPending) {
    return (
      <View className="px-5 pt-3" testID="tickets-saved-loading" accessibilityLabel="Loading">
        <Skeleton className="h-24 w-full rounded-lg" />
      </View>
    );
  }
  if (!saved.data?.length) {
    return <ErrorState variant="offline" message={words.offlineNone} testID="tickets-offline" />;
  }
  return (
    <ScrollView testID="tickets-saved">
      <Text className="mx-5 mb-3 rounded-md bg-surface-muted px-3 py-2 text-caption text-text-muted">
        {words.offline}
      </Text>
      <Card flush className="mx-5 px-4">
        {saved.data.map((t, i) => (
          <ListItem
            key={t.id}
            icon="ticket-outline"
            title={t.title}
            subtitle={[t.whenLabel, t.ticketTypeName, t.seatLabel].filter(Boolean).join(' · ')}
            onPress={() => openTicket(t.id)}
            last={i === saved.data.length - 1}
            testID={`saved-ticket-${t.id}`}
          />
        ))}
      </Card>
    </ScrollView>
  );
}

/** Upcoming and past tickets, and transfers waiting both ways (Library → Tickets, /tickets). */
export function MyTickets() {
  const online = useOnline();
  const [group, setGroup] = useState<'upcoming' | 'past'>('upcoming');
  const query = useMyTickets(group);
  const transfers = useTicketTransfers().data?.data ?? [];
  const items = query.data?.pages.flatMap((p) => p.data);

  // At the door there may be no network: keep every upcoming ticket on the phone now.
  const ids =
    group === 'upcoming' && items
      ? items
          .filter((t) => t.state === 'active')
          .slice(0, SAVE)
          .map((t) => t.id)
          .join(',')
      : '';
  useEffect(() => {
    if (ids) void saveForOffline(ids.split(','));
  }, [ids]);

  if (!items && (!online || (query.isError && isOfflineError(query.error)))) {
    return <SavedTickets />;
  }
  const past = group === 'past';
  return (
    <PagedList
      query={query}
      testID="tickets"
      header={
        <View className="gap-4 py-4">
          <Helping />
          <Waiting transfers={transfers} />
          <SegmentedControl
            options={[
              { value: 'upcoming', label: words.upcoming },
              { value: 'past', label: words.past },
            ]}
            value={group}
            onChange={setGroup}
            className="mx-5"
            accessibilityLabel={words.title}
            testID="tickets-group"
          />
        </View>
      }
      empty={
        <EmptyState
          icon="ticket-outline"
          title={past ? words.emptyPastTitle : words.emptyTitle}
          description={past ? words.emptyPastBody : words.emptyBody}
          actionLabel={past ? undefined : words.find}
          onAction={past ? undefined : () => router.push('/events')}
          testID="tickets-empty"
        />
      }
      renderItem={(t) => <TicketRow ticket={t} />}
    />
  );
}

/** /tickets (R15): the same list as Library → Tickets, for links and notifications. */
export function MyTicketsScreen() {
  return (
    <Screen padded={false} edges={['top']} testID="tickets-screen">
      <ScreenHeader title={words.title} fallback="/library" testID="tickets-header" />
      <View className="flex-1">
        <MyTickets />
      </View>
    </Screen>
  );
}
