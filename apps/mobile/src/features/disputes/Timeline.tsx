import Ionicons from '@expo/vector-icons/Ionicons';
import type { TimelineActor, TimelineEvent, TimelineEventType } from '@nexa/api-contract';
import { Image } from 'expo-image';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { whenWords } from './dispute-ui';

type IconName = ComponentProps<typeof Ionicons>['name'];

const icons: Partial<Record<TimelineEventType, IconName>> = {
  order_placed: 'cart-outline',
  payment_received: 'card-outline',
  added_to_library: 'library-outline',
  refund_requested: 'flag-outline',
  note_added: 'document-text-outline',
  evidence_added: 'images-outline',
  seller_approved: 'checkmark-circle-outline',
  seller_declined: 'close-circle-outline',
  escalated: 'shield-outline',
  auto_escalated: 'time-outline',
  admin_decided_refund: 'shield-checkmark-outline',
  admin_decided_no_refund: 'shield-outline',
  refunded: 'cash-outline',
  refund_failed: 'alert-circle-outline',
  chargeback_opened: 'business-outline',
  order_accepted: 'checkmark-circle-outline',
  order_declined: 'close-circle-outline',
  accept_window_missed: 'time-outline',
  packed: 'cube-outline',
  dispatched: 'bicycle-outline',
  courier_booked: 'bicycle-outline',
  courier_booking_failed: 'alert-circle-outline',
  ready_for_pickup: 'storefront-outline',
  tracking_update: 'navigate-outline',
  delivered: 'home-outline',
  picked_up: 'hand-left-outline',
  confirmed_received: 'checkmark-done-outline',
  auto_confirmed: 'checkmark-done-outline',
  funds_released: 'cash-outline',
  reservation_expired: 'hourglass-outline',
  return_requested: 'return-down-back-outline',
  returned_to_sender: 'return-down-back-outline',
  problem_reported: 'alert-circle-outline',
};

/**
 * The order's timeline: every state change and note, oldest first, with who and when. It is
 * a record, not a conversation: no replies, no typing, no read receipts.
 */
export function Timeline({
  events,
  viewer,
  testID = 'timeline',
}: {
  events: TimelineEvent[];
  /** The viewer's own entries say "You". */
  viewer: 'buyer' | 'seller';
  testID?: string;
}) {
  const { colors } = useTheme();
  const who = (actor: TimelineActor) => (actor === viewer ? copy.you : copy.actors[actor]);
  return (
    <View testID={testID} accessibilityRole="list">
      {events.map((e, i) => (
        <View
          key={e.id}
          className="flex-row gap-3"
          testID={`${testID}-${i}`}
          accessible
          accessibilityLabel={`${copy.events[e.type]}, ${who(e.actor)}, ${whenWords(e.at)}`}>
          <View className="items-center">
            <View className="h-7 w-7 items-center justify-center rounded-full bg-surface-muted">
              <Ionicons name={icons[e.type] ?? 'ellipse-outline'} size={14} color={colors.text} />
            </View>
            {i < events.length - 1 ? <View className="w-px flex-1 bg-border" /> : null}
          </View>
          <View className="flex-1 gap-1 pb-4">
            <Text className="text-sm text-text" testID={`${testID}-${i}-type`}>
              {copy.events[e.type]}
            </Text>
            <Text className="text-xs text-text-muted" testID={`${testID}-${i}-meta`}>
              {who(e.actor)} · {whenWords(e.at)}
            </Text>
            {e.note ? (
              <Text className="text-sm text-text" testID={`${testID}-${i}-note`}>
                {e.note}
              </Text>
            ) : null}
            {e.evidence.length ? (
              <View className="flex-row flex-wrap gap-2">
                {e.evidence.map((ev) => (
                  <View key={ev.id} className="h-14 w-14 overflow-hidden rounded-sm">
                    <Image
                      source={{ uri: ev.url }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      cachePolicy="none"
                      accessibilityLabel={copy.status.evidence}
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}
