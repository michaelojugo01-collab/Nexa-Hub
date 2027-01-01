import type { EventAttendee } from '@nexa/api-contract';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Card,
  EmptyState,
  IconButton,
  Input,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Text,
} from '@/components';
import { PagedList } from '@/features/common/query-ui';
import { errorMessage } from '@/lib/api/error-message';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { toast } from '@/stores/toast-store';

import { IconLine, TicketBadge } from './event-ui';
import { ownerCopy } from './owner-copy';
import { useEventGuests, useExportGuests, type GuestStatus } from './use-my-events';

const words = ownerCopy.guests;

/** One guest: a phone number or email only when they agreed (the server leaves it out if not). */
function Guest({ guest: g }: { guest: EventAttendee }) {
  const type = [g.ticketTypeName, g.seatLabel].filter(Boolean).join(' · ');
  return (
    <Card className="mx-5 mb-3 gap-1.5" testID={`guest-${g.ticketId}`}>
      <View className="flex-row items-start justify-between gap-3">
        <Text variant="label" className="flex-1 text-text">
          {g.name}
        </Text>
        {g.state === 'active' ? null : <TicketBadge state={g.state} label={g.stateLabel} />}
      </View>
      <IconLine icon="ticket-outline" text={`${type} · ${g.code}`} />
      {g.checkedInLabel ? <IconLine icon="time-outline" text={g.checkedInLabel} /> : null}
      {g.phone ? <IconLine icon="call-outline" text={g.phone} /> : null}
      {g.email ? <IconLine icon="mail-outline" text={g.email} /> : null}
      {g.answers.map((a) => (
        <View key={a.question} className="pt-1">
          <Text className="text-caption text-text-muted">{a.question}</Text>
          <Text className="text-body-sm text-text">{a.answer}</Text>
        </View>
      ))}
    </Card>
  );
}

/** /seller/events/[id]/guests (R15): who's coming, what they answered, who's already in. */
export function EventGuestsScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const [status, setStatus] = useState<GuestStatus>('all');
  const [text, setText] = useState('');
  const q = useDebouncedValue(text.trim(), 300);
  const query = useEventGuests(id, status, q);
  const save = useExportGuests(id);
  const first = query.data?.pages[0];
  const searching = !!q || status !== 'all';
  return (
    <Screen padded={false} testID="event-guests-screen">
      <ScreenHeader
        title={words.title}
        fallback="/seller/events"
        right={
          <IconButton
            icon="share-outline"
            accessibilityLabel={words.export}
            disabled={save.isPending || !first}
            onPress={() =>
              save.mutate(undefined, {
                onSuccess: (ok) => ok || toast.show(words.exportFailed, 'error'),
                onError: (error) => toast.show(errorMessage(error), 'error'),
              })
            }
            className="-mr-3"
            testID="event-guests-export"
          />
        }
        testID="event-guests-header"
      />
      <View className="gap-3 px-5 py-3">
        <Input
          label={words.search}
          value={text}
          onChangeText={setText}
          autoCorrect={false}
          clearable
          testID="event-guests-search"
        />
        <SegmentedControl<GuestStatus>
          options={[
            { value: 'all', label: words.all },
            { value: 'in', label: words.in },
            { value: 'out', label: words.out },
          ]}
          value={status}
          onChange={setStatus}
          accessibilityLabel={words.title}
          testID="event-guests-status"
        />
      </View>
      <PagedList
        query={query}
        keyOf={(g) => g.ticketId}
        testID="event-guests"
        header={
          first ? (
            <View className="gap-1 px-5 pb-4">
              <Text variant="label" className="text-text" testID="event-guests-count">
                {first.countLabel}
              </Text>
              <Text className="text-caption text-text-muted">{first.contactNote}</Text>
            </View>
          ) : undefined
        }
        empty={
          <EmptyState
            icon="people-outline"
            title={searching ? words.noneTitle : words.emptyTitle}
            description={searching ? words.noneBody : words.emptyBody}
            testID="event-guests-empty"
          />
        }
        renderItem={(g) => <Guest guest={g} />}
      />
    </Screen>
  );
}
