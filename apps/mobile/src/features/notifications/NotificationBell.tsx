import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useUnreadCount } from './use-notifications';

/**
 * The way into the notifications inbox: a bell with the server's unread count. Refreshed on
 * open, on return to the foreground and when a push arrives (NotificationHost).
 */
export function NotificationBell({ testID = 'notification-bell' }: { testID?: string }) {
  const { colors } = useTheme();
  const unread = useUnreadCount(true).data ?? 0;
  return (
    <Pressable
      onPress={() => router.push('/notifications')}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? copy.inbox.bellUnread(unread) : copy.inbox.bell}
      hitSlop={12}
      testID={testID}
      className="h-10 w-10 items-center justify-center rounded-full active:opacity-70">
      <Ionicons
        name={unread > 0 ? 'notifications' : 'notifications-outline'}
        size={24}
        color={colors.text}
      />
      {unread > 0 ? (
        <View
          className="absolute right-0.5 top-0.5 min-w-4 items-center rounded-full bg-primary px-1"
          testID={`${testID}-badge`}>
          <Text className="font-display text-caption text-text-inverse">
            {unread > 99 ? '99+' : unread}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
