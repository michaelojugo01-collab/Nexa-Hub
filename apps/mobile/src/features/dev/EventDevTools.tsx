import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Input, Text } from '@/components';
import { mockEvents } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

/** R15 tools (Dev settings, mock only): play Nexa for event reviews, and sell an event out. */
export function EventDevTools() {
  const on = useFeatureFlag('events');
  const [note, setNote] = useState('Please add the full address.');
  const list = useQuery({
    queryKey: ['ticketing', 'dev'],
    queryFn: () => mockEvents!.devEvents(),
    enabled: !!mockEvents && on,
  });
  if (!mockEvents) return null;
  const nexa = mockEvents;
  const button = (label: string, testID: string, job: () => Promise<boolean>) => (
    <Button
      key={testID}
      label={label}
      size="sm"
      variant="secondary"
      onPress={() =>
        void job().then(async (done) => {
          await queryClient.invalidateQueries();
          toast.show(done ? 'Done' : 'Nothing changed', done ? 'success' : 'error');
        })
      }
      testID={testID}
    />
  );
  const events = list.data ?? [];
  return (
    <Card flush className="px-4" testID="dev-events">
      <Text className="pt-3 font-display text-label text-text">Events (R15): play Nexa</Text>
      <FlagToggle
        flag="events"
        title="Flag: events"
        subtitle="Events and tickets, for guests and organisers (off by default)"
      />
      <FlagToggle
        flag="eventTransfers"
        title="Flag: eventTransfers"
        subtitle="Sending a ticket to someone else (off by default)"
      />
      {on ? (
        <View className="gap-3 pb-3">
          <Input
            label="Note to the organiser"
            value={note}
            onChangeText={setNote}
            testID="dev-events-note"
          />
          {events
            .filter((e) => e.state === 'in_review')
            .map((e) => (
              <View key={e.id} className="gap-2 border-t border-border py-3">
                <Text className="text-body-sm text-text">{e.title}</Text>
                <View className="flex-row flex-wrap gap-2">
                  {button('Approve', `dev-event-${e.id}-approve`, () =>
                    nexa.devReview(e.id, 'approve', null),
                  )}
                  {button('Ask for changes', `dev-event-${e.id}-changes`, () =>
                    nexa.devReview(e.id, 'changes', note),
                  )}
                  {button('Reject', `dev-event-${e.id}-reject`, () =>
                    nexa.devReview(e.id, 'reject', note),
                  )}
                </View>
              </View>
            ))}
          {events
            .filter((e) => e.state === 'published' || e.state === 'sold_out')
            .map((e) => (
              <View key={e.id} className="gap-2 border-t border-border py-3">
                <Text className="text-body-sm text-text">{e.title}</Text>
                <View className="flex-row flex-wrap gap-2">
                  {e.state === 'sold_out'
                    ? button('Free the places', `dev-event-${e.id}-free`, () =>
                        nexa.devSellOut(e.id, false),
                      )
                    : button('Sell out', `dev-event-${e.id}-sell-out`, () =>
                        nexa.devSellOut(e.id, true),
                      )}
                </View>
              </View>
            ))}
        </View>
      ) : null}
    </Card>
  );
}
