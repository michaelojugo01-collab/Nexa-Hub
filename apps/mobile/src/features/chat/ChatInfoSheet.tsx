import type { Conversation } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { Avatar, Button, Sheet } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { refreshChat } from './use-chat';

/** Who you're talking to, mute, block or unblock, report, and a safety tip. */
export function ChatInfoSheet({
  c,
  visible,
  onClose,
  onReport,
}: {
  c: Conversation;
  visible: boolean;
  onClose: () => void;
  onReport: () => void;
}) {
  const [confirmBlock, setConfirmBlock] = useState(false);
  const name = c.other.store ? c.other.store.name : c.other.displayName;
  const done = (message?: string) => {
    refreshChat(c.id);
    if (message) toast.show(message, 'success');
  };
  const mute = useMutation({
    mutationFn: (muted: boolean) => api.updateConversation(c.id, { muted }),
    onSuccess: () => done(),
    onError: (e) => toast.show(errorMessage(e), 'error'),
  });
  const block = useMutation({
    mutationFn: async () => {
      if (c.blockedByMe) await api.unblockUser(c.other.userId);
      else await api.blockUser(c.other.userId);
    },
    onSuccess: () => {
      setConfirmBlock(false);
      onClose();
      done(c.blockedByMe ? copy.info.unblocked : copy.info.blocked);
    },
    onError: (e) => toast.show(errorMessage(e), 'error'),
  });

  return (
    <Sheet visible={visible} onClose={onClose} title={copy.chat.info} testID="chat-info">
      {confirmBlock ? (
        <View className="gap-3 pb-2">
          <Text className="text-base font-semibold text-text">
            {copy.info.blockTitle(c.other.displayName)}
          </Text>
          <Text className="text-sm text-text">{copy.info.blockBody}</Text>
          <Button
            label={copy.info.blockYes}
            onPress={() => block.mutate()}
            loading={block.isPending}
            testID="chat-info-block-confirm"
          />
          <Button label={copy.info.cancel} variant="ghost" onPress={() => setConfirmBlock(false)} />
        </View>
      ) : (
        <View className="gap-3 pb-2">
          <View className="flex-row items-center gap-3">
            <Avatar name={name} uri={c.other.avatarUrl} size="lg" />
            <View className="flex-1">
              <Text className="text-base font-semibold text-text">{name}</Text>
              {c.other.username ? (
                <Text className="text-sm text-text-muted">@{c.other.username}</Text>
              ) : null}
            </View>
          </View>
          {c.other.store ? (
            <Button
              label={copy.info.viewStore}
              variant="secondary"
              onPress={() => {
                onClose();
                router.push(`/store/${c.other.store!.slug}`);
              }}
              testID="chat-info-store"
            />
          ) : c.other.username ? (
            <Button
              label={copy.info.viewProfile}
              variant="secondary"
              onPress={() => {
                onClose();
                router.push(`/user/${c.other.username}`);
              }}
              testID="chat-info-profile"
            />
          ) : null}
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-text">{copy.info.mute}</Text>
            <Switch
              value={c.muted}
              onValueChange={(v) => mute.mutate(v)}
              accessibilityLabel={copy.info.mute}
              testID="chat-info-mute"
            />
          </View>
          <Button
            label={c.blockedByMe ? copy.info.unblock : copy.info.block}
            variant="secondary"
            onPress={() => (c.blockedByMe ? block.mutate() : setConfirmBlock(true))}
            loading={block.isPending}
            testID="chat-info-block"
          />
          <Button
            label={copy.info.report}
            variant="ghost"
            onPress={onReport}
            testID="chat-info-report"
          />
          <Text className="text-xs text-text-muted" testID="chat-info-safety">
            {copy.info.safety}
          </Text>
        </View>
      )}
    </Sheet>
  );
}
