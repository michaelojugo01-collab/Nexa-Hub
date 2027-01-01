import { isApiError, type TicketTransfer } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, EmptyState, Screen, ScreenHeader, Text } from '@/components';
import { DocumentsTick, Loaded, Notice } from '@/features/common/query-ui';
import { GuestGate } from '@/features/guest/GuestGate';
import { appVersion } from '@/features/legal/use-legal';
import { TickBox } from '@/features/legal/TickBox';
import { errorMessage } from '@/lib/api/error-message';
import { shareLink } from '@/lib/share';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { EventCover, IconLine } from './event-ui';
import { useAcceptTransfer, useCancelTransfer, useSignedIn, useTicketTransfer } from './use-events';

const words = copy.transfer;

const LOOK = {
  pending: { variant: 'warning', icon: 'time' },
  accepted: { variant: 'success' },
  cancelled: { variant: 'neutral', icon: 'arrow-undo' },
  declined: { variant: 'neutral', icon: 'close' },
  expired: { variant: 'neutral', icon: 'time' },
} as const;

function TransferView({ transfer: t }: { transfer: TicketTransfer }) {
  const [ofAge, setOfAge] = useState(false);
  const versions = t.documents.map((d) => `${d.id}:${d.version}`).join();
  const [ticked, setTicked] = useState<string | null>(null);
  const accept = useAcceptTransfer(t.id);
  const cancel = useCancelTransfer(t.id);
  const received = t.direction === 'received';
  const ready = (!t.documents.length || ticked === versions) && (!t.ageNote || ofAge);
  const problem = accept.error ?? cancel.error;

  const share = () => {
    if (!t.inviteUrl) return;
    const line = words.shareMessage(t.event.title);
    shareLink({
      url: t.inviteUrl,
      message: `${line}: ${t.inviteUrl}`,
      iosMessage: line,
    }).catch(() => toast.show(copy.event.shareFailed, 'error'));
  };

  const main = t.can.accept ? (
    <Button
      label={words.accept}
      fullWidth
      disabled={!ready || cancel.isPending}
      loading={accept.isPending}
      onPress={() =>
        accept.mutate(
          {
            confirmAge: ofAge,
            acceptances: t.documents.map((d) => ({ documentId: d.id, version: d.version })),
            appVersion: appVersion(),
          },
          {
            onSuccess: (ticket) => {
              toast.show(words.accepted, 'success');
              router.replace({ pathname: '/tickets/[id]', params: { id: ticket.id } });
            },
          },
        )
      }
      testID="transfer-accept"
    />
  ) : t.inviteUrl ? (
    <Button label={words.share} fullWidth onPress={share} testID="transfer-share" />
  ) : t.ticketId && received ? (
    <Button
      label={words.seeTicket}
      fullWidth
      onPress={() => router.replace({ pathname: '/tickets/[id]', params: { id: t.ticketId! } })}
      testID="transfer-open-ticket"
    />
  ) : null;

  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="transfer-screen"
      footer={
        main || t.can.cancel ? (
          <View className="gap-2">
            {main}
            {t.can.cancel ? (
              <Button
                label={received ? words.decline : words.cancel}
                variant="ghost"
                fullWidth
                loading={cancel.isPending}
                disabled={accept.isPending}
                onPress={() => cancel.mutate()}
                testID="transfer-cancel"
              />
            ) : null}
          </View>
        ) : undefined
      }>
      <ScreenHeader
        title={received ? words.receivedTitle : words.sentTitle}
        fallback="/tickets"
        testID="transfer-header"
      />
      <View className="gap-5 px-5 py-4">
        <EventCover uri={t.event.coverUrl} className="aspect-4/3 w-full rounded-lg" />
        <View className="gap-2">
          <Badge
            label={t.stateLabel}
            {...LOOK[t.state]}
            className="self-start"
            testID="transfer-state"
          />
          <Text
            accessibilityRole="header"
            variant="heading"
            className="text-text"
            testID="transfer-event">
            {t.event.title}
          </Text>
          <IconLine icon="calendar-outline" text={t.event.whenLabel} />
          <IconLine icon="location-outline" text={t.event.place.label} />
          <IconLine
            icon="ticket-outline"
            text={[t.ticketTypeName, t.seatLabel].filter(Boolean).join(' · ')}
          />
          <IconLine
            icon="person-outline"
            text={received ? words.from(t.otherName) : words.confirmTo(t.otherName)}
            testID="transfer-other"
          />
        </View>
        <Notice body={t.message} testID="transfer-message" />
        {t.can.accept && t.ageNote ? (
          <View>
            <Notice body={t.ageNote} icon="id-card-outline" testID="transfer-age-note" />
            <TickBox
              checked={ofAge}
              onChange={setOfAge}
              label={words.ageTick}
              testID="transfer-age"
            />
          </View>
        ) : null}
        {t.can.accept && t.documents.length ? (
          <DocumentsTick
            documents={t.documents}
            label={copy.checkout.termsTick}
            ticked={ticked === versions}
            onTick={(on) => setTicked(on ? versions : null)}
            testID="ticket-terms"
          />
        ) : null}
        {problem ? <Notice body={errorMessage(problem)} testID="transfer-error" /> : null}
      </View>
    </Screen>
  );
}

/**
 * /ticket-transfers/[id] (R15): a ticket on its way, for the one who sent it and the one it's
 * for. Anyone else gets the server's neutral "not found", whatever they guessed.
 */
export function TransferScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const signedIn = useSignedIn();
  const query = useTicketTransfer(id);
  if (!signedIn) {
    return (
      <GuestGate reason="transfer" returnTo={`/ticket-transfers/${id}`} testID="guest-transfer" />
    );
  }
  if (query.data) return <TransferView key={query.data.id} transfer={query.data} />;
  const missing = isApiError(query.error) && query.error.status === 404;
  return (
    <Screen padded={false} testID="transfer-screen">
      <ScreenHeader title={words.receivedTitle} fallback="/tickets" testID="transfer-header" />
      {missing ? (
        <EmptyState
          icon="ticket-outline"
          title={words.notFound}
          description={words.wrongAccount}
          testID="transfer-not-found"
        />
      ) : (
        <View className="px-5">
          <Loaded query={query} testID="transfer">
            {() => null}
          </Loaded>
        </View>
      )}
    </Screen>
  );
}
