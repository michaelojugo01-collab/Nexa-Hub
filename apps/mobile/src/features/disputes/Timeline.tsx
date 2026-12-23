import type Ionicons from '@expo/vector-icons/Ionicons';
import type { TimelineActor, TimelineEvent, TimelineEventType } from '@nexa/api-contract';
import type { ComponentProps } from 'react';

import { EventTimeline } from '@/components';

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

/** The order's timeline: every state change and note, oldest first, with who and when. */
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
  const who = (actor: TimelineActor) => (actor === viewer ? copy.you : copy.actors[actor]);
  return (
    <EventTimeline
      testID={testID}
      items={events.map((e) => ({
        id: e.id,
        icon: icons[e.type] ?? 'ellipse-outline',
        title: copy.events[e.type],
        meta: `${who(e.actor)} · ${whenWords(e.at)}`,
        note: e.note,
        images: e.evidence.map((ev) => ({ id: ev.id, url: ev.url, label: copy.status.evidence })),
      }))}
    />
  );
}
