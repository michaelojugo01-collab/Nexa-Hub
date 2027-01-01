import type { EventStaffMember } from '@nexa/api-contract';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  Input,
  ListItem,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Sheet,
  Text,
} from '@/components';
import { Loaded } from '@/features/common/query-ui';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { ownerCopy } from './owner-copy';
import { useAddStaff, useEventStaff, useRemoveStaff } from './use-my-events';

const words = ownerCopy.helpers;
type Way = 'username' | 'phone';

function AddSheet({ id, visible, onClose }: { id: string; visible: boolean; onClose: () => void }) {
  const [way, setWay] = useState<Way>('username');
  const [who, setWho] = useState('');
  const add = useAddStaff(id);
  const close = () => {
    setWho('');
    add.reset();
    onClose();
  };
  const person = who.trim();
  return (
    <Sheet visible={visible} onClose={close} title={words.to} testID="helper-sheet">
      <View className="gap-4 pb-2">
        <SegmentedControl<Way>
          options={[
            { value: 'username', label: copy.transfer.username },
            { value: 'phone', label: copy.transfer.phone },
          ]}
          value={way}
          onChange={(next) => {
            setWay(next);
            setWho('');
            add.reset();
          }}
          accessibilityLabel={words.to}
          testID="helper-way"
        />
        {way === 'username' ? (
          <Input
            label={copy.transfer.usernameLabel}
            value={who}
            onChangeText={setWho}
            placeholder={copy.transfer.usernamePlaceholder}
            autoCapitalize="none"
            autoCorrect={false}
            testID="helper-username"
          />
        ) : (
          <Input
            label={copy.transfer.phoneLabel}
            kind="phone"
            value={who}
            onChangeText={setWho}
            helper={words.phoneHelp}
            testID="helper-phone"
          />
        )}
        {add.isError ? (
          <Text className="text-body-sm text-error" testID="helper-error">
            {errorMessage(add.error)}
          </Text>
        ) : null}
        <Button
          label={words.save}
          fullWidth
          disabled={!person}
          loading={add.isPending}
          onPress={() =>
            add.mutate(
              way === 'username' ? { username: person.replace(/^@/, '') } : { phone: person },
              {
                onSuccess: () => {
                  close();
                  toast.show(words.saved, 'success');
                },
              },
            )
          }
          testID="helper-save"
        />
      </View>
    </Sheet>
  );
}

function Helpers({ id, helpers }: { id: string; helpers: EventStaffMember[] }) {
  const [leaving, setLeaving] = useState<EventStaffMember | null>(null);
  const remove = useRemoveStaff(id);
  return (
    <>
      {helpers.length ? (
        <Card flush className="px-4">
          {helpers.map((h, i) => (
            <ListItem
              key={h.id}
              icon="person-outline"
              title={h.username ? `${h.name} (@${h.username})` : h.name}
              subtitle={h.label}
              right={
                <View className="flex-row items-center">
                  {h.waiting ? <Badge label={words.waiting} variant="warning" icon="time" /> : null}
                  <IconButton
                    icon="close"
                    accessibilityLabel={words.remove(h.name)}
                    onPress={() => setLeaving(h)}
                    testID={`helper-${h.id}-remove`}
                  />
                </View>
              }
              last={i === helpers.length - 1}
              testID={`helper-${h.id}`}
            />
          ))}
        </Card>
      ) : (
        <EmptyState
          icon="people-outline"
          title={words.emptyTitle}
          description={words.emptyBody}
          testID="helpers-empty"
        />
      )}
      <Sheet
        visible={!!leaving}
        onClose={() => setLeaving(null)}
        title={words.removeTitle(leaving?.name ?? '')}
        testID="helper-remove-sheet">
        <View className="gap-3">
          <Text className="text-body text-text">{words.removeBody}</Text>
          {remove.isError ? (
            <Text className="text-body-sm text-error">{errorMessage(remove.error)}</Text>
          ) : null}
          <Button
            label={words.removeConfirm}
            fullWidth
            loading={remove.isPending}
            onPress={() =>
              leaving && remove.mutate(leaving.id, { onSuccess: () => setLeaving(null) })
            }
            testID="helper-remove-confirm"
          />
          <Button
            label={words.keep}
            variant="ghost"
            fullWidth
            onPress={() => setLeaving(null)}
            testID="helper-remove-keep"
          />
        </View>
      </Sheet>
    </>
  );
}

/** /seller/events/[id]/helpers (R15): who may check tickets at this event, and nothing else. */
export function EventHelpersScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const staff = useEventStaff(id);
  const [adding, setAdding] = useState(false);
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="event-helpers-screen"
      footer={
        <Button
          label={words.add}
          fullWidth
          disabled={!staff.data}
          onPress={() => setAdding(true)}
          testID="helper-add"
        />
      }>
      <ScreenHeader title={words.title} fallback="/seller/events" testID="event-helpers-header" />
      <View className="gap-5 px-5 py-4">
        <Text className="text-body text-text-muted">{words.body}</Text>
        <Loaded query={staff} testID="event-helpers">
          {(s) => <Helpers id={id} helpers={s.data} />}
        </Loaded>
      </View>
      <AddSheet id={id} visible={adding} onClose={() => setAdding(false)} />
    </Screen>
  );
}
