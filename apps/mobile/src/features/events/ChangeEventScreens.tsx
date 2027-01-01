import type { EventDetailsChange, MyEvent } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Button, Input, Screen, ScreenHeader, Sheet, Text } from '@/components';
import { Loaded, Notice, Section } from '@/features/common/query-ui';
import { RuleNote } from '@/features/guidance/RuleNote';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { DateTimeField } from './DateTimeField';
import { draftOf, inputOf } from './event-draft';
import { RadioCard } from './NewEventScreen';
import { ownerCopy } from './owner-copy';
import { StateField } from './StateField';
import { useEventOptions } from './use-events';
import {
  useCancelEvent,
  useChangeDetails,
  useEventMoney,
  useMyEvent,
  usePostponeEvent,
} from './use-my-events';

/** The event, or its loading and error states under the same header. */
function WithEvent({
  title,
  allowed,
  testID,
  children,
}: {
  title: string;
  /** The server's `can`: a screen opened too late shows where the event stands instead. */
  allowed: (e: MyEvent) => boolean;
  testID: string;
  children: (e: MyEvent) => ReactNode;
}) {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const event = useMyEvent(id);
  if (event.data && allowed(event.data)) return <>{children(event.data)}</>;
  return (
    <Screen padded={false} testID={testID}>
      <ScreenHeader title={title} fallback="/seller/events" testID={`${testID}-header`} />
      <View className="px-5 py-4">
        <Loaded query={event} testID={`${testID}-load`}>
          {(e) => <Notice title={e.stateLabel} body={e.stateLine} testID={`${testID}-closed`} />}
        </Loaded>
      </View>
    </Screen>
  );
}

const back = (id: string) =>
  router.dismissTo({ pathname: '/seller/events/[id]', params: { id } } as never);

function Details({ event: e }: { event: MyEvent }) {
  const w = ownerCopy.details;
  const form = ownerCopy.editor;
  const online = e.kind === 'online';
  const options = useEventOptions();
  const change = useChangeDetails(e);
  const [d, setDraft] = useState(() => ({ ...draftOf(e), joinUrl: '' }));
  const set = (patch: Partial<typeof d>) => setDraft((old) => ({ ...old, ...patch }));
  /** Only what was changed goes: the server tells guests exactly that. */
  const body = (): Omit<EventDetailsChange, 'expectedVersion'> => {
    const next = inputOf(d, online);
    const old = inputOf(draftOf(e), online);
    const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
    return {
      ...(next.title !== old.title ? { title: next.title } : {}),
      ...(next.description !== old.description ? { description: next.description } : {}),
      ...(differs(next.lineup, old.lineup) ? { lineup: next.lineup } : {}),
      ...(next.doorsAt !== old.doorsAt ? { doorsAt: next.doorsAt } : {}),
      ...(next.venue && differs(next.venue, old.venue) ? { venue: next.venue } : {}),
      ...(next.online?.joinUrl ? { joinUrl: next.online.joinUrl } : {}),
    };
  };
  const changes = body();
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="event-details-screen"
      footer={
        <View className="gap-2">
          {change.isError ? (
            <Text className="text-body-sm text-error" testID="event-details-error">
              {errorMessage(change.error)}
            </Text>
          ) : null}
          <Button
            label={w.save}
            fullWidth
            disabled={!Object.keys(changes).length}
            loading={change.isPending}
            onPress={() =>
              change.mutate(changes, {
                onSuccess: () => {
                  toast.show(w.saved, 'success');
                  back(e.id);
                },
              })
            }
            testID="event-details-save"
          />
        </View>
      }>
      <ScreenHeader title={w.title} fallback="/seller/events" testID="event-details-header" />
      <View className="gap-4 px-5 py-4">
        {e.detailsNote ? <Notice body={e.detailsNote} testID="event-details-note" /> : null}
        <Input
          label={form.details.name}
          value={d.title}
          onChangeText={(title) => set({ title })}
          maxLength={80}
          testID="event-details-title"
        />
        <Input
          label={form.details.about}
          value={d.description}
          onChangeText={(description) => set({ description })}
          multiline
          testID="event-details-description"
        />
        <Input
          label={form.details.lineup}
          value={d.lineup}
          onChangeText={(lineup) => set({ lineup })}
          helper={form.details.lineupHelper}
          multiline
          testID="event-details-lineup"
        />
        {online ? (
          <Input
            label={form.place.link}
            kind="url"
            value={d.joinUrl}
            onChangeText={(joinUrl) => set({ joinUrl })}
            placeholder="https://"
            helper={w.linkHelper}
            testID="event-details-link"
          />
        ) : (
          <>
            <DateTimeField
              label={form.place.doors}
              value={d.doorsAt}
              near={d.startsAt}
              onChange={(doorsAt) => set({ doorsAt })}
              clearable
              testID="event-details-doors"
            />
            <Input
              label={form.place.venue}
              value={d.venueName}
              onChangeText={(venueName) => set({ venueName })}
              testID="event-details-venue"
            />
            <Input
              label={form.place.address}
              value={d.address}
              onChangeText={(address) => set({ address })}
              testID="event-details-address"
            />
            <Input
              label={form.place.landmark}
              value={d.landmark}
              onChangeText={(landmark) => set({ landmark })}
              testID="event-details-landmark"
            />
            <Input
              label={form.place.city}
              value={d.city}
              onChangeText={(city) => set({ city })}
              testID="event-details-city"
            />
            <StateField
              states={options.data?.states ?? []}
              value={d.stateSlug}
              onChange={(stateSlug) => set({ stateSlug })}
              testID="event-details-state"
            />
          </>
        )}
      </View>
    </Screen>
  );
}

/** /seller/events/[id]/details (R15): what may still change, and who has to say yes. */
export const ChangeDetailsScreen = () => (
  <WithEvent
    title={ownerCopy.details.title}
    allowed={(e) => e.can.changeDetails}
    testID="event-details-screen">
    {(e) => <Details event={e} />}
  </WithEvent>
);

function NewDate({ event: e }: { event: MyEvent }) {
  const w = ownerCopy.date;
  const place = ownerCopy.editor.place;
  const waiting = e.can.setNewDate;
  const move = usePostponeEvent(e);
  const [known, setKnown] = useState(waiting);
  const [startsAt, setStart] = useState<string | null>(null);
  const [endsAt, setEnd] = useState<string | null>(null);
  const [doorsAt, setDoors] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const title = waiting ? w.newTitle : w.title;
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="event-date-screen"
      footer={
        <View className="gap-2">
          {move.isError ? (
            <Text className="text-body-sm text-error" testID="event-date-error">
              {errorMessage(move.error)}
            </Text>
          ) : null}
          <Button
            label={w.save}
            fullWidth
            disabled={known && (!startsAt || !endsAt)}
            loading={move.isPending}
            onPress={() =>
              move.mutate(
                {
                  startsAt: known ? startsAt : null,
                  endsAt: known ? endsAt : null,
                  doorsAt: known ? doorsAt : null,
                  message: message.trim() || null,
                },
                {
                  onSuccess: () => {
                    toast.show(w.saved, 'success');
                    back(e.id);
                  },
                },
              )
            }
            testID="event-date-save"
          />
        </View>
      }>
      <ScreenHeader title={title} fallback="/seller/events" testID="event-date-header" />
      <View className="gap-4 px-5 py-4">
        {waiting ? null : (
          <View accessibilityRole="radiogroup" className="gap-3">
            <RadioCard
              title={w.known}
              selected={known}
              onPress={() => setKnown(true)}
              testID="event-date-known"
            />
            <RadioCard
              title={w.unknown}
              selected={!known}
              onPress={() => setKnown(false)}
              testID="event-date-unknown"
            />
          </View>
        )}
        <RuleNote id={known ? 'event_new_date' : 'event_no_date'} testID="event-date-rule" />
        {known ? (
          <>
            <DateTimeField
              label={place.starts}
              value={startsAt}
              near={e.input.startsAt}
              onChange={setStart}
              testID="event-date-start"
            />
            <DateTimeField
              label={place.ends}
              value={endsAt}
              near={startsAt ?? e.input.endsAt}
              opensAt="21:00"
              onChange={setEnd}
              testID="event-date-end"
            />
            {e.kind === 'in_person' ? (
              <DateTimeField
                label={place.doors}
                value={doorsAt}
                near={startsAt}
                opensAt="17:00"
                onChange={setDoors}
                clearable
                testID="event-date-doors"
              />
            ) : null}
          </>
        ) : null}
        <Input
          label={w.message}
          value={message}
          onChangeText={setMessage}
          placeholder={w.messagePlaceholder}
          multiline
          testID="event-date-message"
        />
      </View>
    </Screen>
  );
}

/** /seller/events/[id]/date (R15): move it, or say that the date isn't known yet. */
export const MoveEventScreen = () => (
  <WithEvent
    title={ownerCopy.date.title}
    allowed={(e) => e.can.postpone || e.can.setNewDate}
    testID="event-date-screen">
    {(e) => <NewDate event={e} />}
  </WithEvent>
);

function Cancel({ event: e }: { event: MyEvent }) {
  const w = ownerCopy.cancel;
  const money = useEventMoney(e.id);
  const cancel = useCancelEvent(e);
  const [message, setMessage] = useState('');
  const [sure, setSure] = useState(false);
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="event-cancel-screen"
      footer={
        <Button
          label={w.next}
          fullWidth
          // What happens to the money has to be on the screen before anyone can say yes.
          disabled={!message.trim() || !money.data}
          onPress={() => setSure(true)}
          testID="event-cancel-next"
        />
      }>
      <ScreenHeader title={w.title} fallback="/seller/events" testID="event-cancel-header" />
      <View className="gap-6 px-5 py-4">
        <Text accessibilityRole="header" variant="heading" className="text-text">
          {e.input.title}
        </Text>
        <Section title={w.what}>
          <Loaded query={money} testID="event-cancel-effect">
            {(m) => (
              <View className="gap-3" testID="event-cancel-effects">
                {m.cancelEffect.map((line) => (
                  <Text key={line} className="text-body text-text">
                    • {line}
                  </Text>
                ))}
              </View>
            )}
          </Loaded>
        </Section>
        <Input
          label={w.message}
          value={message}
          onChangeText={setMessage}
          placeholder={w.messagePlaceholder}
          multiline
          testID="event-cancel-message"
        />
      </View>
      <Sheet
        visible={sure}
        onClose={() => {
          setSure(false);
          cancel.reset();
        }}
        title={w.sure}
        testID="event-cancel-sheet">
        <View className="gap-3">
          <Text className="text-body text-text">{w.sureBody}</Text>
          {cancel.isError ? (
            <Text className="text-body-sm text-error" testID="event-cancel-error">
              {errorMessage(cancel.error)}
            </Text>
          ) : null}
          <Button
            label={w.confirm}
            fullWidth
            loading={cancel.isPending}
            onPress={() =>
              cancel.mutate(message.trim(), {
                onSuccess: () => {
                  setSure(false);
                  toast.show(w.done, 'success');
                  back(e.id);
                },
              })
            }
            testID="event-cancel-confirm"
          />
          <Button
            label={w.keep}
            variant="ghost"
            fullWidth
            disabled={cancel.isPending}
            onPress={() => setSure(false)}
            testID="event-cancel-keep"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

/** /seller/events/[id]/cancel (R15): what it means for guests and money, then one clear yes. */
export const CancelEventScreen = () => (
  <WithEvent
    title={ownerCopy.cancel.title}
    allowed={(e) => e.can.cancel}
    testID="event-cancel-screen">
    {(e) => <Cancel event={e} />}
  </WithEvent>
);
