import type { EventState, MyEventSummary } from '@nexa/api-contract';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ListItem,
  Screen,
  ScreenHeader,
  Text,
} from '@/components';
import { PressableScale } from '@/components/internal/PressableScale';
import { PagedList } from '@/features/common/query-ui';

import { EventCover, IconLine } from './event-ui';
import { ownerCopy } from './owner-copy';
import { useEventOptions } from './use-events';
import { useMyEvents } from './use-my-events';

const words = ownerCopy.list;

const LOOK: Record<EventState, Pick<ComponentProps<typeof Badge>, 'variant' | 'icon'>> = {
  draft: { variant: 'neutral', icon: 'create' },
  in_review: { variant: 'warning' },
  rejected: { variant: 'error' },
  published: { variant: 'success' },
  sales_paused: { variant: 'neutral', icon: 'pause' },
  sold_out: { variant: 'info', icon: 'ticket' },
  postponed: { variant: 'warning', icon: 'time' },
  cancelled: { variant: 'error' },
  live: { variant: 'success', icon: 'radio' },
  ended: { variant: 'neutral', icon: 'flag' },
  settled: { variant: 'neutral', icon: 'checkmark-done' },
};

export function MyEventBadge({
  state,
  label,
  testID,
}: {
  state: EventState;
  label: string;
  testID?: string;
}) {
  return <Badge label={label} {...LOOK[state]} testID={testID} />;
}

function Row({ event: e }: { event: MyEventSummary }) {
  const title = e.title || words.untitled;
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/seller/events/[id]', params: { id: e.id } })}
      accessibilityRole="button"
      accessibilityLabel={[title, e.stateLabel, e.whenLabel, e.salesLabel]
        .filter(Boolean)
        .join(', ')}
      className="mx-5 mb-3 flex-row gap-3 rounded-lg border border-border bg-surface p-3"
      testID={`my-event-${e.id}`}>
      <EventCover uri={e.coverUrl} className="h-24 w-24 rounded-md" />
      <View className="flex-1 gap-1">
        <View className="flex-row">
          <MyEventBadge state={e.state} label={e.stateLabel} testID={`my-event-${e.id}-state`} />
        </View>
        <Text variant="label" className="text-text" numberOfLines={2}>
          {title}
        </Text>
        {e.whenLabel ? <IconLine icon="calendar-outline" text={e.whenLabel} /> : null}
        {e.salesLabel ? <IconLine icon="ticket-outline" text={e.salesLabel} /> : null}
      </View>
    </PressableScale>
  );
}

/** /seller/events (R15): every event I host, drafts included. */
export function MyEventsScreen() {
  const list = useMyEvents();
  const campus = !!useEventOptions().data?.campusGroups;
  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      footer={
        <Button
          label={words.new}
          fullWidth
          onPress={() => router.push('/seller/events/new')}
          testID="my-events-new"
        />
      }
      testID="my-events-screen">
      <ScreenHeader title={ownerCopy.title} fallback="/store" testID="my-events-header" />
      <PagedList
        query={list}
        testID="my-events"
        header={
          <View className="px-5 pb-4 pt-2">
            {campus ? (
              <Card flush className="px-4">
                <ListItem
                  icon="school-outline"
                  title={words.groups}
                  subtitle={words.groupsBody}
                  onPress={() => router.push('/seller/events/groups')}
                  last
                  testID="my-events-groups"
                />
              </Card>
            ) : null}
          </View>
        }
        empty={
          <EmptyState
            icon="calendar-outline"
            title={words.emptyTitle}
            description={words.emptyBody}
            testID="my-events-empty"
          />
        }
        renderItem={(e) => <Row event={e} />}
      />
    </Screen>
  );
}
