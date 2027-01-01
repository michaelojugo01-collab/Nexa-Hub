import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, EmptyState, Input, Screen, ScreenHeader } from '@/components';
import { PagedList } from '@/features/common/query-ui';
import { RuleNote } from '@/features/guidance/RuleNote';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { UpdateCard } from './EventFeeds';
import { ownerCopy } from './owner-copy';
import { useEventMessages, useMyEvent, useSendMessage } from './use-my-events';

const words = ownerCopy.messages;

/**
 * /seller/events/[id]/messages (R15): one-way news for everyone with a ticket. Changes, a new
 * date and a cancellation are written here by the server.
 */
export function EventMessagesScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const event = useMyEvent(id);
  const query = useEventMessages(id);
  const send = useSendMessage(id);
  const [text, setText] = useState('');
  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      testID="event-messages-screen"
      footer={
        event.data?.can.sendUpdate ? (
          <View className="gap-2">
            <Input
              label={words.label}
              value={text}
              onChangeText={setText}
              placeholder={words.placeholder}
              multiline
              error={send.isError ? errorMessage(send.error) : undefined}
              testID="event-message-text"
            />
            <RuleNote id="event_messages" />
            <Button
              label={words.send}
              fullWidth
              disabled={!text.trim()}
              loading={send.isPending}
              onPress={() =>
                send.mutate(text.trim(), {
                  onSuccess: () => {
                    setText('');
                    toast.show(words.sent, 'success');
                  },
                })
              }
              testID="event-message-send"
            />
          </View>
        ) : undefined
      }>
      <ScreenHeader title={words.title} fallback="/seller/events" testID="event-messages-header" />
      <PagedList
        query={query}
        testID="event-messages"
        header={<View className="h-4" />}
        empty={
          <EmptyState
            icon="megaphone-outline"
            title={words.emptyTitle}
            description={words.emptyBody}
            testID="event-messages-empty"
          />
        }
        renderItem={(u) => <UpdateCard update={u} />}
      />
    </Screen>
  );
}
