import type { EventTicket } from '@nexa/api-contract';
import { lightColors } from '@nexa/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Button, Card, IconButton, ListItem, Screen, ScreenHeader, Text } from '@/components';
import { Loaded, Notice } from '@/features/common/query-ui';
import { useFeatureFlag } from '@/lib/flags';
import { openExternal } from '@/lib/open-external';

import { copy } from './copy';
import { placeIcon, TicketBadge } from './event-ui';
import { passOf, type SavedTicket } from './saved-tickets';
import { JoinCard, ProblemRow, RefundPart, ReviewPart, UpdatesRow } from './TicketExtras';
import { useBrightScreen } from './use-bright-screen';
import { useMyTickets, useTicket } from './use-events';

const words = copy.ticket;
const QR_SIZE = 240;

/** What the door needs: the code, the type and seat, the name. The same online and offline. */
function Pass({ pass: p }: { pass: SavedTicket }) {
  const usable = p.state === 'active' && !!p.token;
  return (
    <Card className="items-center gap-4" testID="ticket-pass">
      {usable ? (
        <>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={words.qr(p.title)}
            className="rounded-md"
            testID="ticket-qr">
            <QRCode
              value={p.token!}
              size={QR_SIZE}
              // Dark on light in both themes: many scanners can't read an inverted code.
              color={lightColors.text}
              backgroundColor={lightColors.surface}
              quietZone={12}
              ecl="M"
            />
          </View>
          <View className="items-center gap-1">
            <Text variant="overline" className="text-text-muted">
              {words.code}
            </Text>
            <Text variant="heading" className="text-text" selectable testID="ticket-code">
              {p.code}
            </Text>
          </View>
        </>
      ) : (
        <TicketBadge state={p.state} label={p.stateLabel} testID="ticket-state" />
      )}
      <View className="items-center gap-1">
        <Text variant="subheading" className="text-center text-text">
          {[p.ticketTypeName, p.seatLabel].filter(Boolean).join(' · ')}
        </Text>
        <Text className="text-center text-body text-text" testID="ticket-holder">
          {p.holderName}
        </Text>
        <Text className="text-center text-body-sm text-text-muted" testID="ticket-status-line">
          {p.statusLine}
        </Text>
      </View>
    </Card>
  );
}

/** Previous and next ticket for the same event: a table or a group at one door. */
function Siblings({ ticket: t }: { ticket: EventTicket }) {
  const mine =
    useMyTickets('upcoming')
      .data?.pages.flatMap((p) => p.data)
      .filter((x) => x.event.id === t.event.id) ?? [];
  const at = mine.findIndex((x) => x.id === t.id);
  if (mine.length < 2 || at < 0) return null;
  const go = (i: number) => router.setParams({ id: mine[i]!.id });
  return (
    <View className="flex-row items-center justify-between" testID="ticket-siblings">
      <IconButton
        icon="chevron-back"
        accessibilityLabel={words.previous}
        disabled={at === 0}
        onPress={() => go(at - 1)}
        testID="ticket-previous"
      />
      <Text variant="label" className="text-text" testID="ticket-position">
        {words.of(at + 1, mine.length)}
      </Text>
      <IconButton
        icon="chevron-forward"
        accessibilityLabel={words.next}
        disabled={at === mine.length - 1}
        onPress={() => go(at + 1)}
        testID="ticket-next"
      />
    </View>
  );
}

function Facts({ pass: p, onPlace }: { pass: SavedTicket; onPlace?: () => void }) {
  return (
    <Card flush className="px-4">
      <ListItem
        icon="calendar-outline"
        title={p.whenLabel}
        subtitle={p.doorsLabel ?? undefined}
        testID="ticket-when"
      />
      <ListItem
        icon={placeIcon(p.kind)}
        title={p.place}
        fullText
        subtitle={onPlace ? copy.event.directions : undefined}
        onPress={onPlace}
        last
        testID="ticket-where"
      />
    </Card>
  );
}

function Online({ ticket: t }: { ticket: EventTicket }) {
  const transfers = useFeatureFlag('eventTransfers');
  const pass = passOf(t);
  const venue = t.venue;
  const send = transfers ? t.transfer : null;
  return (
    <>
      <Siblings ticket={t} />
      {t.notice ? (
        <Notice
          title={t.notice.title}
          body={t.notice.message}
          icon="alert-circle-outline"
          testID="ticket-notice"
        />
      ) : null}
      <Pass pass={pass} />
      <ReviewPart key={t.review.mine?.at} ticket={t} />
      {t.checkIdNote ? (
        <Notice body={t.checkIdNote} icon="id-card-outline" testID="ticket-check-id" />
      ) : null}
      <JoinCard ticket={t} />
      <Facts pass={pass} onPlace={venue ? () => void openExternal(venue.mapUrl) : undefined} />
      <UpdatesRow ticket={t} />
      {send?.pending ? (
        <Card flush className="px-4">
          <ListItem
            icon="paper-plane-outline"
            title={copy.tickets.sentBody(send.pending.otherName)}
            subtitle={send.pending.message}
            fullText
            onPress={() =>
              router.push({
                pathname: '/ticket-transfers/[id]',
                params: { id: send.pending!.id },
              })
            }
            last
            testID="ticket-transfer-pending"
          />
        </Card>
      ) : send ? (
        <View className="gap-2">
          {send.allowed ? (
            <Button
              label={words.send}
              variant="secondary"
              fullWidth
              onPress={() => router.push({ pathname: '/tickets/[id]/send', params: { id: t.id } })}
              testID="ticket-send"
            />
          ) : null}
          <Text className="text-center text-caption text-text-muted" testID="ticket-transfer-label">
            {send.label}
          </Text>
        </View>
      ) : null}
      <RefundPart ticket={t} />
      <ProblemRow ticket={t} />
      <Card flush className="px-4">
        <ListItem
          icon="information-circle-outline"
          title={words.event}
          onPress={() => router.push({ pathname: '/events/[id]', params: { id: t.event.id } })}
          last={!t.orderId}
          testID="ticket-event"
        />
        {t.orderId ? (
          <ListItem
            icon="receipt-outline"
            title={words.order}
            onPress={() => router.push({ pathname: '/orders/[id]', params: { id: t.orderId! } })}
            last
            testID="ticket-order"
          />
        ) : null}
      </Card>
    </>
  );
}

/** /tickets/[id] (R15): the signed code for the door. Without network, the copy on this phone. */
export function TicketScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { online, saved } = useTicket(id);
  const offline = !online.data && saved.data ? saved.data : null;
  const showing = online.data ? online.data.state === 'active' : !!offline;
  useBrightScreen(showing);
  const title = online.data?.event.title ?? offline?.title;
  return (
    <Screen scroll padded={false} edges={['top', 'bottom']} testID="ticket-screen">
      <ScreenHeader title={words.title} fallback="/tickets" testID="ticket-header" />
      <View className="gap-5 px-5 py-4">
        {title ? (
          <Text
            accessibilityRole="header"
            className="text-center font-display text-title text-text"
            testID="ticket-title">
            {title}
          </Text>
        ) : null}
        {online.data ? (
          <Online ticket={online.data} />
        ) : offline ? (
          <>
            <Text
              className="rounded-md bg-surface-muted px-3 py-2 text-caption text-text-muted"
              testID="ticket-offline">
              {words.savedOffline}
            </Text>
            <Pass pass={offline} />
            <Facts pass={offline} />
          </>
        ) : (
          <Loaded query={online} testID="ticket">
            {() => null}
          </Loaded>
        )}
      </View>
    </Screen>
  );
}
