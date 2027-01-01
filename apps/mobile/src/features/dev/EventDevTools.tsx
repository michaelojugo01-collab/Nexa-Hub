import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, ChipRow, Input, Text } from '@/components';
import { mockEvents } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

/** R15 tools (Dev settings, mock only): play Nexa for event reviews, sell an
 * event out, move it or cancel it, jump to any of its moments, and play both sides of the door. */
export function EventDevTools() {
  const on = useFeatureFlag('events');
  const [note, setNote] = useState('Please add the full address.');
  const [picked, setPicked] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['ticketing', 'dev'],
    queryFn: () => mockEvents!.devEvents(),
    enabled: !!mockEvents && on,
  });
  const events = list.data ?? [];
  const chosen = events.find((e) => e.id === picked) ?? events[0];
  const moments = useQuery({
    queryKey: ['ticketing', 'dev', 'moments', chosen?.id],
    queryFn: () => mockEvents!.dev.moments(chosen!.id),
    enabled: !!mockEvents && !!chosen,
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
      <FlagToggle
        flag="eventEarlyPayouts"
        title="Flag: eventEarlyPayouts"
        subtitle="Trusted organisers get part of their ticket money early (off by default)"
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
          <ChipRow
            label="Event"
            options={events.map((e) => ({ key: e.id, label: `${e.title} (${e.state})` }))}
            value={chosen?.id ?? ''}
            onChange={setPicked}
            className="-mx-4 grow-0"
            testID="dev-events-pick"
          />
          {chosen ? (
            <View className="gap-3" testID="dev-event-tools">
              <View className="flex-row flex-wrap gap-2">
                {chosen.state === 'sold_out'
                  ? button('Free the places', 'dev-event-free', () =>
                      nexa.devSellOut(chosen.id, false),
                    )
                  : button('Sell out', 'dev-event-sell-out', () =>
                      nexa.devSellOut(chosen.id, true),
                    )}
                {button('Postpone', 'dev-event-postpone', () => nexa.dev.postpone(chosen.id))}
                {button('Cancel, refund all', 'dev-event-cancel', () => nexa.dev.cancel(chosen.id))}
                {button('Send a ticket to Ngozi', 'dev-event-transfer', () =>
                  nexa.dev.transfer(chosen.id),
                )}
                {button('Two phones, one ticket', 'dev-event-two-phones', () =>
                  nexa.dev.twoPhones(chosen.id),
                )}
              </View>
              <Text className="text-caption text-text-muted">
                Move the clock to just after (every module moves with it; it can’t go back):
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {(moments.data ?? []).map((m) =>
                  button(`${m.label} · ${m.when}`, `dev-event-go-${m.key}`, () =>
                    nexa.dev.goTo(m.at),
                  ),
                )}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
