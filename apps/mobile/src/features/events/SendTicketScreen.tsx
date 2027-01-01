import type { EventTicket } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Input, Screen, ScreenHeader, SegmentedControl, Text } from '@/components';
import { Loaded, Notice } from '@/features/common/query-ui';
import { errorMessage } from '@/lib/api/error-message';
import { track } from '@/lib/analytics';

import { copy } from './copy';
import { IconLine } from './event-ui';
import { useSendTicket, useTicket } from './use-events';

const words = copy.transfer;
type Way = 'username' | 'phone';

function Form({ ticket: t }: { ticket: EventTicket }) {
  const [way, setWay] = useState<Way>('username');
  const [to, setTo] = useState('');
  const [confirming, setConfirming] = useState(false);
  const send = useSendTicket(t.id);
  const who = to.trim();
  const type = [t.ticketTypeName, t.seatLabel].filter(Boolean).join(' · ');

  const submit = () =>
    send.mutate(way === 'username' ? { username: who.replace(/^@/, '') } : { phone: who }, {
      onSuccess: (transfer) => {
        track('ticket_sent', { eventId: t.event.id });
        router.replace({ pathname: '/ticket-transfers/[id]', params: { id: transfer.id } });
      },
      // Back to the field, with the server's words.
      onError: () => setConfirming(false),
    });

  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="send-screen"
      footer={
        <View className="gap-2">
          <Button
            label={confirming ? words.confirm : words.next}
            fullWidth
            disabled={!who}
            loading={send.isPending}
            onPress={confirming ? submit : () => setConfirming(true)}
            testID={confirming ? 'send-confirm' : 'send-next'}
          />
          {confirming ? (
            <Button
              label={words.back}
              variant="ghost"
              fullWidth
              disabled={send.isPending}
              onPress={() => setConfirming(false)}
              testID="send-back"
            />
          ) : null}
        </View>
      }>
      <ScreenHeader title={words.title} fallback="/tickets" testID="send-header" />
      <View className="gap-5 px-5 py-4">
        <View className="gap-1.5 rounded-md bg-surface-muted p-4">
          <Text variant="label" className="text-text">
            {t.event.title}
          </Text>
          <IconLine icon="calendar-outline" text={t.event.whenLabel} />
          <IconLine icon="ticket-outline" text={type} />
        </View>
        {confirming ? (
          <View className="gap-2" testID="send-check">
            <Text accessibilityRole="header" variant="heading" className="text-text">
              {words.confirmTitle}
            </Text>
            <Text variant="subheading" className="text-text" testID="send-check-to">
              {words.confirmTo(way === 'username' ? `@${who.replace(/^@/, '')}` : who)}
            </Text>
            <Text className="text-body text-text-muted">{words.body}</Text>
          </View>
        ) : (
          <>
            <Text className="text-body text-text-muted">{words.body}</Text>
            <View className="gap-3">
              <Text accessibilityRole="header" variant="label" className="text-text">
                {words.to}
              </Text>
              <SegmentedControl<Way>
                options={[
                  { value: 'username', label: words.username },
                  { value: 'phone', label: words.phone },
                ]}
                value={way}
                onChange={(next) => {
                  setWay(next);
                  setTo('');
                  send.reset();
                }}
                accessibilityLabel={words.to}
                testID="send-way"
              />
              {way === 'username' ? (
                <Input
                  label={words.usernameLabel}
                  value={to}
                  onChangeText={setTo}
                  placeholder={words.usernamePlaceholder}
                  autoCapitalize="none"
                  autoCorrect={false}
                  testID="send-username"
                />
              ) : (
                <Input
                  label={words.phoneLabel}
                  kind="phone"
                  value={to}
                  onChangeText={setTo}
                  helper={words.phoneHelp}
                  testID="send-phone"
                />
              )}
            </View>
            <Text className="text-caption text-text-muted">{words.noSelling}</Text>
          </>
        )}
        {send.isError ? <Notice body={errorMessage(send.error)} testID="send-error" /> : null}
      </View>
    </Screen>
  );
}

/** /tickets/[id]/send (R15): who gets it, then one clear check before the old code stops. */
export function SendTicketScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { online } = useTicket(id);
  const t = online.data;
  if (t?.transfer?.allowed) return <Form ticket={t} />;
  return (
    <Screen padded={false} testID="send-screen">
      <ScreenHeader title={words.title} fallback="/tickets" testID="send-header" />
      <View className="px-5 py-4">
        {t ? (
          <Notice body={t.transfer?.label ?? t.statusLine} testID="send-not-allowed" />
        ) : (
          <Loaded query={online} testID="send">
            {() => null}
          </Loaded>
        )}
      </View>
    </Screen>
  );
}
