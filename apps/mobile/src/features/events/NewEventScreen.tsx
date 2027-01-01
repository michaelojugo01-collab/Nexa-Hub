import type { EventKind, EventOptions, EventOrganiserOption } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import {
  Avatar,
  Button,
  Screen,
  ScreenHeader,
  SelectionMark,
  StepProgress,
  Text,
} from '@/components';
import { DocumentsTick, Loaded, Notice } from '@/features/common/query-ui';
import { errorMessage } from '@/lib/api/error-message';
import { cn } from '@/lib/cn';

import { ownerCopy } from './owner-copy';
import { useEventOptions } from './use-events';
import { useCreateEvent } from './use-my-events';

const words = ownerCopy.kind;

/** One big choice out of a few. */
export function RadioCard({
  title,
  body,
  left,
  selected,
  onPress,
  testID,
}: {
  title: string;
  body?: string;
  left?: ReactNode;
  selected: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={body ? `${title}. ${body}` : title}
      className={cn(
        'min-h-12 flex-row items-center gap-3 rounded-lg border bg-surface p-4',
        selected ? 'border-text' : 'border-border',
      )}
      testID={testID}>
      {left}
      <View className="flex-1 gap-1">
        <Text variant="label" className="text-text">
          {title}
        </Text>
        {body ? <Text className="text-body-sm text-text-muted">{body}</Text> : null}
      </View>
      <SelectionMark kind="radio" selected={selected} />
    </Pressable>
  );
}

const keyOf = (o: EventOrganiserOption) => `${o.kind}:${o.id}`;

function Form({ options: o }: { options: EventOptions }) {
  const create = useCreateEvent();
  const [kind, setKind] = useState<EventKind | null>(null);
  const [who, setWho] = useState(() => (o.organisers[0] ? keyOf(o.organisers[0]) : ''));
  const versions = o.documents.map((d) => `${d.id}:${d.version}`).join();
  const [ticked, setTicked] = useState<string | null>(null);
  const organiser = o.organisers.find((x) => keyOf(x) === who);
  const accepted = !o.documents.length || ticked === versions;
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="new-event-screen"
      footer={
        o.canCreate ? (
          <Button
            label={words.next}
            fullWidth
            disabled={!kind || !organiser || !accepted}
            loading={create.isPending}
            onPress={() =>
              kind &&
              organiser &&
              create.mutate(
                {
                  kind,
                  organiserKind: organiser.kind,
                  organiserId: organiser.id,
                  acceptances: o.documents.map((d) => ({ documentId: d.id, version: d.version })),
                },
                {
                  onSuccess: (e) =>
                    router.replace({ pathname: '/seller/events/[id]/edit', params: { id: e.id } }),
                },
              )
            }
            testID="new-event-next"
          />
        ) : undefined
      }>
      <ScreenHeader
        title={ownerCopy.editor.title}
        fallback="/seller/events"
        testID="new-event-header"
      />
      <View className="gap-6 px-5 py-4">
        {!o.canCreate ? (
          <>
            <Notice body={o.createBlock?.message ?? ''} testID="new-event-block" />
            <Button
              label={words.openStore}
              fullWidth
              onPress={() => router.push('/seller/launch')}
              testID="new-event-open-store"
            />
            {o.campusGroups ? (
              <Button
                label={words.group}
                variant="secondary"
                fullWidth
                onPress={() => router.push('/seller/events/groups')}
                testID="new-event-group"
              />
            ) : null}
          </>
        ) : (
          <>
            <StepProgress step={1} total={ownerCopy.steps.length} label={ownerCopy.steps[0]} />
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {words.title}
            </Text>
            <View accessibilityRole="radiogroup" className="gap-3">
              <RadioCard
                title={words.inPerson}
                body={words.inPersonBody}
                selected={kind === 'in_person'}
                onPress={() => setKind('in_person')}
                testID="new-event-in_person"
              />
              <RadioCard
                title={words.online}
                body={words.onlineBody}
                selected={kind === 'online'}
                onPress={() => setKind('online')}
                testID="new-event-online"
              />
            </View>
            {o.organisers.length > 1 ? (
              <View className="gap-3">
                <Text accessibilityRole="header" variant="heading" className="text-text">
                  {words.organiser}
                </Text>
                <View accessibilityRole="radiogroup" className="gap-3">
                  {o.organisers.map((x) => (
                    <RadioCard
                      key={keyOf(x)}
                      title={x.name}
                      body={x.reviewNote ?? undefined}
                      left={<Avatar name={x.name} uri={x.avatarUrl} size="sm" />}
                      selected={who === keyOf(x)}
                      onPress={() => setWho(keyOf(x))}
                      testID={`new-event-as-${x.kind}-${x.id}`}
                    />
                  ))}
                </View>
              </View>
            ) : null}
            {organiser?.paidBlock ? (
              <Notice body={organiser.paidBlock.message} testID="new-event-paid-block" />
            ) : null}
            <Notice
              title={o.feeLabel}
              body={o.freeFeeLabel}
              icon="pricetag-outline"
              testID="new-event-fee"
            />
            {o.documents.length ? (
              <DocumentsTick
                documents={o.documents}
                label={words.terms}
                ticked={ticked === versions}
                onTick={(on) => setTicked(on ? versions : null)}
                testID="organiser-terms"
              />
            ) : null}
            {create.isError ? (
              <Notice body={errorMessage(create.error)} testID="new-event-error" />
            ) : null}
          </>
        )}
      </View>
    </Screen>
  );
}

/** /seller/events/new (R15), step 1: in person or online, who hosts, and the organiser terms. */
export function NewEventScreen() {
  const options = useEventOptions();
  if (options.data) return <Form options={options.data} />;
  return (
    <Screen padded={false} testID="new-event-screen">
      <ScreenHeader
        title={ownerCopy.editor.title}
        fallback="/seller/events"
        testID="new-event-header"
      />
      <View className="px-5">
        <Loaded query={options} testID="new-event">
          {() => null}
        </Loaded>
      </View>
    </Screen>
  );
}
