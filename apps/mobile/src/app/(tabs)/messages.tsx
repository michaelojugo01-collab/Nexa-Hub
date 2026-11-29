import { Text } from 'react-native';

import { EmptyState, Screen } from '@/components';

/**
 * Messages tab: reserved for chat between buyers and sellers (owner's change to the spec,
 * docs/decisions.md). Chat isn't built yet; it needs its own module plan. Notifications live
 * at /notifications (the bell on Home).
 */
export default function MessagesScreen() {
  return (
    <Screen testID="messages-screen">
      <Text accessibilityRole="header" className="pt-4 text-2xl font-bold text-text">
        Messages
      </Text>
      <EmptyState
        className="flex-1"
        icon="chatbubbles-outline"
        title="No messages yet"
        description="Chats with buyers and sellers will show up here."
        testID="messages-empty"
      />
    </Screen>
  );
}
