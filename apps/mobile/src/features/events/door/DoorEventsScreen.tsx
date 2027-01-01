import { router } from 'expo-router';
import { View } from 'react-native';

import { Badge, EmptyState, Screen, ScreenHeader, Text } from '@/components';
import { PressableScale } from '@/components/internal/PressableScale';
import { Loaded } from '@/features/common/query-ui';

import { EventCover, IconLine } from '../event-ui';
import { useDoorEvents } from '../use-door-events';
import { doorCopy } from './copy';

const words = doorCopy.list;

/** /tickets/door (R15): the events where I check tickets, as the organiser or a helper. */
export function DoorEventsScreen() {
  const events = useDoorEvents();
  return (
    <Screen scroll padded={false} edges={['top']} testID="door-events-screen">
      <ScreenHeader title={words.title} fallback="/tickets" testID="door-events-header" />
      <View className="gap-3 px-5 py-4">
        <Loaded query={events} testID="door-events">
          {(page) =>
            page.data.length ? (
              <>
                {page.data.map((e) => (
                  <PressableScale
                    key={e.id}
                    onPress={() =>
                      router.push({ pathname: '/tickets/door/[id]', params: { id: e.id } })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={[e.title, e.whenLabel, e.roleLabel, e.label].join(', ')}
                    className="flex-row gap-3 rounded-lg border border-border bg-surface p-3"
                    testID={`door-event-${e.id}`}>
                    <EventCover uri={e.coverUrl} className="h-24 w-24 rounded-md" />
                    <View className="flex-1 gap-1">
                      <Text variant="label" className="text-text" numberOfLines={2}>
                        {e.title}
                      </Text>
                      <IconLine icon="calendar-outline" text={e.whenLabel} lines={2} />
                      <IconLine icon="location-outline" text={e.placeLabel} />
                      <IconLine icon="time-outline" text={e.label} lines={3} />
                      <View className="flex-row pt-1">
                        <Badge label={e.roleLabel} variant="neutral" icon="person" />
                      </View>
                    </View>
                  </PressableScale>
                ))}
              </>
            ) : (
              <EmptyState
                icon="scan-outline"
                title={words.emptyTitle}
                description={words.emptyBody}
                testID="door-events-empty"
              />
            )
          }
        </Loaded>
      </View>
    </Screen>
  );
}
