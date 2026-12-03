import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { Button, Card, Text, Toggle } from '@/components';
import { refreshChat } from '@/features/chat/use-chat';
import { api, mockChat } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { toast } from '@/stores/toast-store';

/** Chat (owner's addition): make the other side write, send a scam-style message, auto-reply. */
export function ChatDevTools({ userId }: { userId: string }) {
  const auto = useQuery({
    queryKey: ['dev', 'chat-auto-reply'],
    queryFn: () => mockChat!.autoReply(),
    enabled: !!mockChat,
  });
  if (!mockChat) return null;

  async function done(message: string) {
    refreshChat();
    await queryClient.invalidateQueries({ queryKey: ['dev', 'chat-auto-reply'] });
    toast.show(message, 'success');
  }

  return (
    <Card className="gap-3" testID="dev-chat">
      <Text className="text-sm font-display text-text">Chat</Text>
      <Button
        label="Reply in my newest chat"
        size="sm"
        variant="secondary"
        onPress={async () => {
          const newest = (await api.listConversations()).data[0];
          if (!newest) return toast.show('No chats yet', 'info');
          await mockChat!.simulateReply(
            newest.id,
            userId,
            'Thanks! Let me check and get back to you.',
          );
          await done(`${newest.other.displayName} replied`);
        }}
        testID="dev-chat-reply"
      />
      <Button
        label="Receive a message request (Tolu)"
        size="sm"
        variant="secondary"
        onPress={async () => {
          await mockChat!.receiveFrom('usr_tolu', userId, 'Hi! Are you selling your notes?');
          await done('Tolu wrote to you');
        }}
        testID="dev-chat-request"
      />
      <Button
        label="Send me a scam-style message"
        size="sm"
        variant="secondary"
        onPress={async () => {
          await mockChat!.receiveFrom(
            'usr_quickdeals',
            userId,
            'Pay ₦3,000 to my Opay account 8123456789 and I’ll send the files on WhatsApp.',
          );
          await done('Quick Deals wrote to you');
        }}
        testID="dev-chat-scam"
      />
      <View className="flex-row items-center justify-between">
        <Text className="flex-1 text-sm text-text">Auto-reply to everything I send</Text>
        <Toggle
          value={!!auto.data}
          onValueChange={(v) => {
            void (async () => {
              await mockChat!.setAutoReply(v);
              await done(v ? 'Auto-reply on' : 'Auto-reply off');
            })();
          }}
          accessibilityLabel="Auto-reply to everything I send"
          testID="dev-chat-auto-reply"
        />
      </View>
    </Card>
  );
}
