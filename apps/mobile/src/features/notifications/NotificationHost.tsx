import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform, View } from 'react-native';

import { Button, Sheet, Text } from '@/components';
import { mockNotifications } from '@/lib/api/client';
import { track } from '@/lib/analytics';
import { secureStorage } from '@/lib/auth/secure-storage';
import { toast } from '@/stores/toast-store';

import { refreshChat, useOpenChat } from '@/features/chat/use-chat';

import { refreshEarner } from '@/features/earner/use-earner';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

import { setUpChannels } from './channels';
import { copy } from './copy';
import { registerPushDevice, watchPushToken } from './push-device';
import { answerSoftAsk, usePushPermission } from './push-permission';
import { openTarget } from './targets';
import { markRead, refreshNotifications } from './use-notifications';

type PushData = { notificationId?: string; target?: unknown; event?: string };

/** While the app is open: no system banner (we show a toast instead), still in the list. */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/**
 * Mock mode: the worker's pushes become LOCAL notifications with the same words and target,
 * but only for this phone's registered device (the server would send to it through Expo).
 */
mockNotifications?.onPush((push) => {
  void secureStorage.getPushDeviceId().then((mine) => {
    if (!mine || !push.deviceIds.includes(mine)) return;
    const data: PushData = { notificationId: push.notificationId, target: push.target };
    void Notifications.scheduleNotificationAsync({
      content: { title: push.title, body: push.body, data },
      trigger: Platform.OS === 'android' ? { channelId: push.category } : null,
    });
  });
});

/** A tap on a notification: mark it read and open its screen. */
function opened(data: PushData, appState: string) {
  track('notification_opened', { event: data.event ?? 'unknown', appState });
  if (data.notificationId) void markRead(data.notificationId).catch(() => undefined);
  openTarget(data.target);
}

let handledColdStart = false;

/**
 * Mounted once while signed in (root layout): Android channels, this phone's registration,
 * taps (closed, background, open), the in-app toast for pushes that arrive while the app is
 * open, the unread badge refresh on foreground, and our own permission card.
 */
export function NotificationHost() {
  useEffect(() => {
    let alive = true;
    void (async () => {
      await setUpChannels();
      await usePushPermission.getState().refresh();
      await registerPushDevice();
      // Opened from a notification while the app was closed (phones only; the web preview has no pushes).
      if (Platform.OS === 'web') return;
      const last = await Notifications.getLastNotificationResponseAsync();
      if (alive && last && !handledColdStart) {
        handledColdStart = true;
        await Notifications.clearLastNotificationResponseAsync();
        opened(last.notification.request.content.data as PushData, 'closed');
      }
    })();
    const stopToken = watchPushToken();
    const received = Notifications.addNotificationReceivedListener((n) => {
      const { title, body, data } = n.request.content;
      const target = (data as PushData | undefined)?.target as
        { type?: string; id?: string } | undefined;
      if (target?.type === 'conversation') {
        refreshChat(target.id);
        // Already reading that chat: the message just appears, no toast.
        if (useOpenChat.getState().id === target.id) return;
      } else {
        refreshNotifications();
        // R12: a level-up arrived while the app is open: the moment asks the server again.
        if (target?.type === 'earner') refreshEarner();
        // R12 Part B: progress, a win, a shipped reward or an airdrop: ask the server again.
        if (target?.type === 'challenge') {
          void queryClient.invalidateQueries({ queryKey: queryKeys.challengesAll });
          void queryClient.invalidateQueries({ queryKey: queryKeys.rewardsAll });
        }
        if (target?.type === 'reward') {
          void queryClient.invalidateQueries({ queryKey: queryKeys.rewardsAll });
        }
        if (target?.type === 'earnings') {
          void queryClient.invalidateQueries({ queryKey: queryKeys.airdrops });
        }
      }
      toast.show([title, body].filter(Boolean).join(' — '), 'info', () =>
        opened(data as PushData, 'foreground'),
      );
    });
    const tapped = Notifications.addNotificationResponseReceivedListener((r) => {
      opened(r.notification.request.content.data as PushData, AppState.currentState ?? 'unknown');
    });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshNotifications();
        void usePushPermission.getState().refresh();
      }
    });
    return () => {
      alive = false;
      stopToken();
      received.remove();
      tapped.remove();
      appState.remove();
    };
  }, []);

  return <SoftAskSheet />;
}

/** Our own short card before the OS prompt (in context, never on first launch). */
function SoftAskSheet() {
  const moment = usePushPermission((s) => s.moment);
  const words = moment ? copy.softAsk[moment] : null;
  return (
    <Sheet
      visible={!!moment}
      onClose={() => void answerSoftAsk(false)}
      title={words?.title}
      testID="push-soft-ask">
      <View className="gap-3 pb-2">
        <Text className="text-sm text-text">{words?.body}</Text>
        <Button
          label={copy.softAsk.yes}
          onPress={() => void answerSoftAsk(true)}
          testID="push-soft-ask-yes"
        />
        <Button
          label={copy.softAsk.no}
          variant="ghost"
          onPress={() => void answerSoftAsk(false)}
          testID="push-soft-ask-no"
        />
      </View>
    </Sheet>
  );
}

/** Test hook: lets a test simulate a fresh app launch. */
export function resetColdStartForTests() {
  handledColdStart = false;
}
