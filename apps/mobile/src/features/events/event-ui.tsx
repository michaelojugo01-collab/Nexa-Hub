import Ionicons from '@expo/vector-icons/Ionicons';
import type { EventTicketState, HostedEventSummary } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { Badge, Text } from '@/components';
import { PressableScale } from '@/components/internal/PressableScale';
import { useTheme } from '@/theme/ThemeProvider';

type IconName = ComponentProps<typeof Ionicons>['name'];
type BadgeProps = Pick<ComponentProps<typeof Badge>, 'variant' | 'icon'>;

export const openEvent = (e: Pick<HostedEventSummary, 'id'>) =>
  router.push({ pathname: '/events/[id]', params: { id: e.id } });

/** The one thing worth a badge on a card: cancelled or postponed first, then places. */
export function EventBadge({
  event: e,
  testID,
}: {
  event: Pick<HostedEventSummary, 'state' | 'stateLabel' | 'availability' | 'availabilityLabel'>;
  testID?: string;
}) {
  if (e.stateLabel) {
    const look: BadgeProps =
      e.state === 'cancelled'
        ? { variant: 'error' }
        : e.state === 'postponed'
          ? { variant: 'warning', icon: 'time' }
          : { variant: 'neutral', icon: 'flag' };
    return <Badge label={e.stateLabel} {...look} testID={testID} />;
  }
  if (!e.availabilityLabel) return null;
  const look: BadgeProps =
    e.availability === 'few_left'
      ? { variant: 'warning', icon: 'flame' }
      : { variant: 'neutral', icon: 'lock-closed' };
  return <Badge label={e.availabilityLabel} {...look} testID={testID} />;
}

/** An event's picture, or a quiet mark when it has none. */
export function EventCover({ uri, className }: { uri: string | null; className: string }) {
  const { colors } = useTheme();
  if (uri) {
    return (
      <Image
        source={{ uri }}
        contentFit="cover"
        transition={200}
        accessible={false}
        className={`${className} bg-surface-muted`}
      />
    );
  }
  return (
    <View className={`${className} items-center justify-center bg-surface-muted`}>
      <Ionicons name="calendar-outline" size={28} color={colors.textMuted} accessible={false} />
    </View>
  );
}

/** Icon and words on one line: when, where. */
export function IconLine({
  icon,
  text,
  lines = 1,
  testID,
}: {
  icon: IconName;
  text: string;
  lines?: number;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-start gap-1.5">
      <Ionicons name={icon} size={14} color={colors.textMuted} accessible={false} />
      <Text className="flex-1 text-caption text-text-muted" numberOfLines={lines} testID={testID}>
        {text}
      </Text>
    </View>
  );
}

export const placeIcon = (kind: HostedEventSummary['kind']): IconName =>
  kind === 'online' ? 'videocam-outline' : 'location-outline';

const spoken = (e: HostedEventSummary) =>
  [e.title, e.whenLabel, e.place.label, e.priceLabel, e.stateLabel ?? e.availabilityLabel]
    .filter(Boolean)
    .join(', ');

/** One event in a list. */
export function EventRow({ event: e }: { event: HostedEventSummary }) {
  return (
    <PressableScale
      onPress={() => openEvent(e)}
      accessibilityRole="button"
      accessibilityLabel={spoken(e)}
      className="mx-5 mb-3 flex-row gap-3 rounded-lg border border-border bg-surface p-3"
      testID={`event-${e.id}`}>
      <EventCover uri={e.coverUrl} className="h-24 w-24 rounded-md" />
      <View className="flex-1 gap-1">
        <Text variant="label" className="text-text" numberOfLines={2}>
          {e.title}
        </Text>
        <IconLine icon="calendar-outline" text={e.whenLabel} />
        <IconLine icon={placeIcon(e.kind)} text={e.place.label} />
        <View className="flex-row flex-wrap items-center gap-2 pt-1">
          <Text variant="label" className="text-text" testID={`event-${e.id}-price`}>
            {e.priceLabel}
          </Text>
          <EventBadge event={e} testID={`event-${e.id}-badge`} />
        </View>
      </View>
    </PressableScale>
  );
}

/** A rail of events (Discover's sections and Home), in the server's order. */
export function EventRail({
  events,
  onPress,
  testID,
}: {
  events: HostedEventSummary[];
  onPress?: (event: HostedEventSummary, position: number) => void;
  testID: string;
}) {
  return (
    <FlashList
      horizontal
      data={events}
      keyExtractor={(e) => e.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: spacing[4] }}
      testID={testID}
      renderItem={({ item: e, index }) => (
        <View className="w-rail px-1">
          <PressableScale
            onPress={() => {
              onPress?.(e, index);
              openEvent(e);
            }}
            accessibilityRole="button"
            accessibilityLabel={spoken(e)}
            className="overflow-hidden rounded-lg border border-border bg-surface"
            testID={`${testID}-${e.id}`}>
            <EventCover uri={e.coverUrl} className="aspect-4/3 w-full" />
            <View className="gap-1 p-3">
              <Text variant="label" className="min-h-10 text-text" numberOfLines={2}>
                {e.title}
              </Text>
              <IconLine icon="calendar-outline" text={e.whenLabel} />
              <IconLine icon={placeIcon(e.kind)} text={e.place.label} />
              <Text variant="label" className="pt-1 text-text" numberOfLines={1}>
                {e.priceLabel}
              </Text>
            </View>
          </PressableScale>
        </View>
      )}
    />
  );
}

const TICKET_BADGE: Record<EventTicketState, BadgeProps> = {
  active: { variant: 'success' },
  transfer_pending: { variant: 'warning', icon: 'paper-plane' },
  transferred_out: { variant: 'neutral', icon: 'arrow-redo' },
  checked_in: { variant: 'info', icon: 'checkmark-done' },
  refunded: { variant: 'neutral', icon: 'arrow-undo' },
  cancelled: { variant: 'error' },
  revoked: { variant: 'error' },
};

export function TicketBadge({
  state,
  label,
  testID,
}: {
  state: EventTicketState;
  label: string;
  testID?: string;
}) {
  return <Badge label={label} {...TICKET_BADGE[state]} testID={testID} />;
}
