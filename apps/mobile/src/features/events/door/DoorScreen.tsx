import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  DetailRow,
  ListItem,
  ProgressBar,
  Screen,
  ScreenHeader,
  Text,
  Toggle,
} from '@/components';
import { Loaded, Notice, Section } from '@/features/common/query-ui';
import { InfoButton } from '@/features/guidance/InfoButton';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { useDoorStatus } from '../use-door-events';
import { doorCopy } from './copy';
import { SyncBar, useDoorSession } from './door-ui';
import { clock, downloadPack } from './door-store';
import { useDoorSoundOn } from './use-door-sound';

const words = doorCopy.hub;

function OfflineCard({ id }: { id: string }) {
  const { door, online, stale } = useDoorSession(id);
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      if (!(await downloadPack(id))) toast.show(words.notKept, 'error');
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
    setBusy(false);
  };
  const ready = !!door.pack;
  return (
    <Section title={words.offline}>
      <Card className="gap-3" testID="door-offline">
        <Text className="text-body-sm text-text" testID="door-offline-state">
          {ready ? words.downloaded(clock(door.packAt)) : words.offlineBody}
        </Text>
        {stale ? <Notice body={words.stale} testID="door-offline-stale" /> : null}
        <Text className="text-caption text-text-muted">{words.deleted}</Text>
        <Button
          label={ready ? words.again : words.download}
          variant="secondary"
          fullWidth
          loading={busy}
          disabled={!online}
          onPress={() => void download()}
          testID="door-download"
        />
      </Card>
    </Section>
  );
}

/** /tickets/door/[id] (R15): how the door is going, and the way to the scanner. */
export function DoorScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { door, online } = useDoorSession(id);
  const status = useDoorStatus(id);
  const sound = useDoorSoundOn();
  const s = status.data;
  const open = s ? s.event.open : !!door.pack;
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="door-screen"
      footer={
        open ? (
          <View className="gap-2">
            <Button
              label={words.scan}
              fullWidth
              onPress={() => router.push({ pathname: '/tickets/door/[id]/scan', params: { id } })}
              testID="door-scan"
            />
            <Button
              label={words.find}
              variant="ghost"
              fullWidth
              onPress={() => router.push({ pathname: '/tickets/door/[id]/find', params: { id } })}
              testID="door-find"
            />
          </View>
        ) : undefined
      }>
      <ScreenHeader
        title={words.title}
        fallback="/tickets/door"
        right={
          <InfoButton explainer="event_offline_check_in" className="-mr-3" testID="door-info" />
        }
        testID="door-header"
      />
      <View className="gap-6 px-5 py-4">
        <SyncBar id={id} online={online} />
        {s || door.pack ? (
          <View className="gap-1">
            <Text accessibilityRole="header" variant="heading" className="text-text">
              {s?.event.title ?? door.pack?.title}
            </Text>
            {s ? <Text className="text-body-sm text-text-muted">{s.event.label}</Text> : null}
            {door.pack?.checkIdNote ? (
              <Text className="text-body-sm text-text-muted">{door.pack.checkIdNote}</Text>
            ) : null}
          </View>
        ) : null}
        {s ? (
          <Section title={words.in}>
            <Card className="gap-3" testID="door-counts">
              <Text variant="title" className="text-text" testID="door-count">
                {s.checkedInLabel}
              </Text>
              <ProgressBar percent={s.percent} label={s.checkedInLabel} testID="door-progress" />
              {s.tiers.map((t) => (
                <DetailRow key={t.name} label={t.name}>
                  <Text className="text-body-sm text-text">{t.label}</Text>
                </DetailRow>
              ))}
              {s.devicesLabel ? (
                <Text className="text-caption text-text-muted">{s.devicesLabel}</Text>
              ) : null}
            </Card>
          </Section>
        ) : online || !door.pack ? (
          <Loaded query={status} testID="door-status">
            {() => null}
          </Loaded>
        ) : null}
        {s?.alerts.length ? (
          <Section title={words.alerts}>
            <View className="gap-3" testID="door-alerts">
              <Text className="text-body-sm text-text-muted">{words.alertsBody}</Text>
              {s.alerts.map((a) => (
                <Notice
                  key={a.id}
                  icon="alert-circle-outline"
                  title={`${a.name} · ${a.ticketTypeName} · ${a.code}`}
                  body={a.message}
                  testID={`door-alert-${a.id}`}
                />
              ))}
            </View>
          </Section>
        ) : null}
        {s || door.pack ? <OfflineCard id={id} /> : null}
        <Card flush className="px-4">
          <ListItem
            icon="volume-high-outline"
            title={words.sound}
            subtitle={words.soundBody}
            right={
              <Toggle
                value={sound.on}
                onValueChange={sound.setOn}
                accessibilityLabel={words.sound}
                testID="door-sound"
              />
            }
            last
          />
        </Card>
      </View>
    </Screen>
  );
}
