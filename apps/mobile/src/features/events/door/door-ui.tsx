import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Text } from '@/components';
import { errorMessage } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';

import { doorCopy } from './copy';
import {
  checkTicket,
  clock,
  isStale,
  loadDoor,
  sendWaiting,
  downloadPack,
  useDoor,
  type DoorInput,
} from './door-store';
import type { DoorResult } from './offline-check';
import { useDoorSound } from './use-door-sound';

const words = doorCopy.bar;
const RETRY_MS = 30_000;

/** Loads what the phone kept, sends what waits, and renews a list that got old. */
export function useDoorSession(id: string) {
  const door = useDoor(id);
  const online = useOnline();
  const focused = useIsFocused();
  const waiting = door.waiting.length > 0;
  const stale = isStale(door);
  useEffect(() => void loadDoor(id), [id]);
  useEffect(() => {
    if (!online || !focused || !waiting) return;
    void sendWaiting(id);
    const timer = setInterval(() => void sendWaiting(id), RETRY_MS);
    return () => clearInterval(timer);
  }, [id, online, focused, waiting]);
  useEffect(() => {
    // Best effort: the hub also shows a button for it.
    if (online && focused && stale) void downloadPack(id).catch(() => undefined);
  }, [id, online, focused, stale]);
  return { door, online, stale };
}

/** One check at a time: a camera reads the same code many times a second. */
export function useChecker(id: string) {
  const [result, setResult] = useState<DoorResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);
  const last = useRef({ text: '', at: 0 });
  const play = useDoorSound();

  const check = async (input: DoorInput) => {
    if (busy.current) return;
    busy.current = true;
    setChecking(true);
    setProblem(null);
    try {
      const r = await checkTicket(id, input);
      const ok = r.outcome === 'valid';
      if (ok) haptics.success();
      else haptics.error();
      play(ok);
      setResult(r);
    } catch (error) {
      haptics.error();
      setProblem(errorMessage(error));
      busy.current = false;
    }
    setChecking(false);
  };
  return {
    result,
    checking,
    problem,
    check,
    /** From the camera: the ticket still in front of it isn't scanned again straight away. */
    scan: (text: string) => {
      const again = last.current.text === text && Date.now() - last.current.at < 4000;
      if (busy.current || again) return;
      last.current = { text, at: Date.now() };
      void check({ text });
    },
    next: () => {
      last.current.at = Date.now();
      busy.current = false;
      setResult(null);
    },
  };
}

/** No network, scans waiting, or all sent: always in words. */
export function SyncBar({ id, online }: { id: string; online: boolean }) {
  const { colors } = useTheme();
  const d = useDoor(id);
  const count = d.waiting.length;
  const text = [
    online ? null : words.offline,
    d.sending ? words.sending : count ? words.waiting(count) : null,
    online && !count && d.syncedAt ? words.synced(clock(d.syncedAt)) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  if (!text && !d.problem) return null;
  return (
    <View
      className="flex-row items-center gap-2 rounded-md bg-surface-muted px-3 py-2"
      accessibilityLiveRegion="polite"
      testID="door-sync">
      {d.sending ? (
        <ActivityIndicator color={colors.textMuted} />
      ) : (
        <Ionicons
          name={online ? (count ? 'cloud-upload-outline' : 'cloud-done-outline') : 'cloud-offline'}
          size={18}
          color={colors.textMuted}
          accessible={false}
        />
      )}
      <View className="flex-1">
        <Text className="text-body-sm text-text" testID="door-sync-text">
          {text}
        </Text>
        {d.problem ? <Text className="text-caption text-error">{d.problem}</Text> : null}
      </View>
      {online && count && !d.sending ? (
        <Button
          label={words.sync}
          variant="ghost"
          size="sm"
          onPress={() => void sendWaiting(id)}
          testID="door-sync-now"
        />
      ) : null}
    </View>
  );
}
