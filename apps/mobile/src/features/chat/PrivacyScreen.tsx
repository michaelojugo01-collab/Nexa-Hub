import type { Block, ChatSettings } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { Avatar, Button, Card, ErrorState, Screen, Skeleton, Text, Toggle } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

import { LeaderboardOptOut } from '@/features/referrals/LeaderboardOptOut';

import { copy } from './copy';
import { refreshChat, useBlocks, useChatSettings } from './use-chat';

/** Profile → Privacy: read receipts, and the people you blocked. */
export function PrivacyScreen() {
  const settings = useChatSettings();
  const blocks = useBlocks();
  const save = useMutation({
    mutationFn: (readReceipts: boolean) => api.updateChatSettings({ readReceipts }),
    onMutate: (readReceipts) => {
      const before = queryClient.getQueryData<ChatSettings>(queryKeys.chatSettings);
      queryClient.setQueryData(queryKeys.chatSettings, { readReceipts });
      return { before };
    },
    onError: (e, _v, ctx) => {
      queryClient.setQueryData(queryKeys.chatSettings, ctx?.before);
      toast.show(errorMessage(e), 'error');
    },
    onSuccess: (s) => {
      queryClient.setQueryData(queryKeys.chatSettings, s);
      refreshChat();
    },
  });
  const unblock = useMutation({
    mutationFn: (userId: string) => api.unblockUser(userId),
    onSuccess: () => refreshChat(),
    onError: (e) => toast.show(errorMessage(e), 'error'),
  });

  const failed = settings.error ?? blocks.error;
  return (
    <Screen padded={false} edges={['bottom']} testID="privacy-screen">
      <Stack.Screen options={{ title: copy.privacy.title }} />
      {!settings.data || !blocks.data ? (
        failed ? (
          <ErrorState
            variant={isOfflineError(failed) ? 'offline' : 'error'}
            message={isOfflineError(failed) ? undefined : copy.privacy.error}
            onRetry={() => {
              void settings.refetch();
              void blocks.refetch();
            }}
            testID="privacy-error"
          />
        ) : (
          <View className="gap-3 px-5 py-4" testID="privacy-loading">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-32 w-full" />
          </View>
        )
      ) : (
        <ScrollView contentContainerClassName="gap-4 px-5 pt-4 pb-10">
          <Card className="flex-row items-center gap-3">
            <View className="flex-1 gap-1">
              <Text className="text-base font-display text-text">{copy.privacy.readReceipts}</Text>
              <Text className="text-sm text-text-muted">{copy.privacy.readReceiptsBody}</Text>
            </View>
            <Toggle
              value={settings.data.readReceipts ?? true}
              onValueChange={(v) => save.mutate(v)}
              accessibilityLabel={copy.privacy.readReceipts}
              testID="privacy-read-receipts"
            />
          </Card>
          <LeaderboardOptOut />
          <Card className="gap-3" testID="privacy-blocked">
            <Text className="text-base font-display text-text">{copy.privacy.blocked}</Text>
            {blocks.data.data.length === 0 ? (
              <Text className="text-sm text-text-muted" testID="privacy-blocked-empty">
                {copy.privacy.blockedEmpty}
              </Text>
            ) : (
              blocks.data.data.map((b: Block) => (
                <View
                  key={b.userId}
                  className="flex-row items-center gap-3"
                  testID={`privacy-blocked-${b.userId}`}>
                  <Avatar name={b.displayName} uri={b.avatarUrl} size="sm" />
                  <Text className="flex-1 text-sm text-text">{b.displayName}</Text>
                  <Button
                    label={copy.privacy.unblock}
                    size="sm"
                    variant="secondary"
                    onPress={() => unblock.mutate(b.userId)}
                    testID={`privacy-unblock-${b.userId}`}
                  />
                </View>
              ))
            )}
          </Card>
        </ScrollView>
      )}
    </Screen>
  );
}
