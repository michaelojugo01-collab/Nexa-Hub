import type { DoorPackTicket } from '@nexa/api-contract';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Badge,
  Button,
  EmptyState,
  Input,
  ListItem,
  Screen,
  ScreenHeader,
  Sheet,
  Text,
} from '@/components';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { doorCopy } from './copy';
import { downloadPack } from './door-store';
import { SyncBar, useChecker, useDoorSession } from './door-ui';
import { ResultView } from './ResultView';

const words = doorCopy.find;
const SHOWN = 50;
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** /tickets/door/[id]/find (R15): from the list on this phone, so it works without network. */
export function FindGuestScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { door, online } = useDoorSession(id);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<DoorPackTicket | null>(null);
  const [busy, setBusy] = useState(false);
  const c = useChecker(id);
  const q = plain(text.trim());
  const found = useMemo(
    () =>
      q.length < 2
        ? []
        : (door.pack?.tickets ?? [])
            .filter((t) => plain(t.name).includes(q) || plain(t.code).includes(q))
            .slice(0, SHOWN),
    [q, door.pack],
  );
  const download = async () => {
    setBusy(true);
    await downloadPack(id).catch((error) => toast.show(errorMessage(error), 'error'));
    setBusy(false);
  };
  const close = () => setChosen(null);
  return (
    <View className="flex-1">
      <Screen padded={false} edges={['top', 'bottom']} testID="find-screen">
        <ScreenHeader title={words.title} fallback="/tickets/door" testID="find-header" />
        <View className="gap-3 px-5 py-3">
          <SyncBar id={id} online={online} />
          {door.pack ? (
            <Input
              label={words.label}
              value={text}
              onChangeText={setText}
              autoCorrect={false}
              autoFocus
              clearable
              testID="find-text"
            />
          ) : null}
        </View>
        {door.pack ? (
          <ScrollView keyboardShouldPersistTaps="handled" testID="find-list">
            {found.map((t) => {
              const used = t.state === 'used' || !!door.seen[t.id];
              return (
                <View key={t.id} className="px-5">
                  <ListItem
                    title={t.name}
                    subtitle={[t.tier, t.seat, t.code].filter(Boolean).join(' · ')}
                    right={
                      used ? (
                        <Badge label={words.used} variant="info" icon="checkmark-done" />
                      ) : t.state === 'stopped' ? (
                        <Badge label={words.stopped} variant="error" />
                      ) : undefined
                    }
                    onPress={() =>
                      // Nothing to confirm when the answer is no: it says why.
                      used || t.state === 'stopped'
                        ? void c.check({ ticketId: t.id })
                        : setChosen(t)
                    }
                    testID={`find-${t.id}`}
                  />
                </View>
              );
            })}
            {found.length ? null : (
              <EmptyState
                icon="search-outline"
                title={q.length < 2 ? words.startTitle : words.noneTitle}
                description={q.length < 2 ? words.startBody : words.noneBody}
                testID="find-empty"
              />
            )}
          </ScrollView>
        ) : (
          <EmptyState
            icon="cloud-download-outline"
            title={words.needTitle}
            description={words.needBody}
            actionLabel={busy ? undefined : doorCopy.hub.download}
            onAction={() => void download()}
            testID="find-need-list"
          />
        )}
        {c.problem && !chosen ? (
          <Text className="px-5 py-3 text-center text-body-sm text-error">{c.problem}</Text>
        ) : null}
      </Screen>
      <Sheet
        visible={!!chosen}
        onClose={close}
        title={words.sure(chosen?.name ?? '')}
        testID="find-sheet">
        <View className="gap-3">
          <Text className="text-body text-text">
            {[chosen?.tier, chosen?.seat, chosen?.code].filter(Boolean).join(' · ')}
          </Text>
          <Text className="text-body-sm text-text-muted">
            {door.pack?.checkIdNote ?? words.sureBody}
          </Text>
          {c.problem ? <Text className="text-body-sm text-error">{c.problem}</Text> : null}
          <Button
            label={words.confirm}
            fullWidth
            loading={c.checking}
            onPress={() => {
              if (chosen) void c.check({ ticketId: chosen.id });
            }}
            testID="find-confirm"
          />
          <Button label={words.keep} variant="ghost" fullWidth onPress={close} testID="find-keep" />
        </View>
      </Sheet>
      {c.result ? (
        <ResultView
          result={c.result}
          onNext={() => {
            close();
            setText('');
            c.next();
          }}
        />
      ) : null}
    </View>
  );
}
