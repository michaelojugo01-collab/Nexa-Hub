import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Button, Celebration, IconButton, Screen, Text } from '@/components';
import { maybeAskForPush } from '@/features/notifications/push-permission';

import { copy } from './copy';
import { saveForOffline, useTicket } from './use-events';

const words = copy.success;

/** The moment the tickets are yours: paid (order status) or free. They are saved for the door. */
export function TicketsReady({
  ticketIds,
  title,
  orderId,
}: {
  ticketIds: string[];
  title: string | undefined;
  orderId?: string;
}) {
  const ids = ticketIds.join(',');
  useEffect(() => {
    void saveForOffline(ids.split(',').filter(Boolean));
  }, [ids]);
  const first = ticketIds[0];
  return (
    <View className="flex-1 justify-between pb-4">
      <View className="gap-3 px-6 pt-6" testID="tickets-ready">
        <Celebration
          place="purchase-success"
          headline={words.headline}
          testID="tickets-ready-moment"
        />
        {title ? (
          <Text className="text-center font-display text-subheading text-text">{title}</Text>
        ) : null}
        <Text className="text-center text-body-sm text-text-muted" testID="tickets-ready-count">
          {words.body(ticketIds.length)}
        </Text>
      </View>
      <View className="gap-3 px-5">
        <Button
          label={ticketIds.length > 1 ? words.openMany : words.open}
          fullWidth
          onPress={() =>
            first
              ? router.replace({ pathname: '/tickets/[id]', params: { id: first } })
              : router.replace('/tickets')
          }
          testID="tickets-ready-open"
        />
        {orderId ? (
          <Button
            label={words.receipt}
            variant="ghost"
            fullWidth
            onPress={() => router.push(`/orders/${orderId}/receipt`)}
            testID="tickets-ready-receipt"
          />
        ) : null}
      </View>
    </View>
  );
}

/** /tickets/ready?ids=… (R15): free tickets, which have no order. */
export function TicketsReadyScreen() {
  const { ids = '' } = useLocalSearchParams<{ ids?: string }>();
  const list = ids.split(',').filter(Boolean);
  const { online } = useTicket(list[0] ?? '');
  useEffect(() => {
    void maybeAskForPush('first_purchase');
  }, []);
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="tickets-ready-screen">
      <View className="flex-row items-center px-2">
        <IconButton
          icon="close"
          accessibilityLabel="Close"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/events'))}
          testID="tickets-ready-close"
        />
      </View>
      <TicketsReady ticketIds={list} title={online.data?.event.title} />
    </Screen>
  );
}
