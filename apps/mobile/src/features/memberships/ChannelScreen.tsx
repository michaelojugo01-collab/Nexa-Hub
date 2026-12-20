import Ionicons from '@expo/vector-icons/Ionicons';
import type { ChannelMessage } from '@nexa/api-contract';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef } from 'react';
import { FlatList, View } from 'react-native';

import { Button, Card, EmptyState, ErrorState, Screen, Skeleton, Text } from '@/components';
import { listTime } from '@/features/chat/chat-ui';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { postLockOf, postActionLabel, runPostAction } from './post-ui';
import { useChannelMessages, useChannels, useMarkChannelRead } from './use-broadcast';

/**
 * A creator's broadcast channel (R3), read only: there is no composer, no reply and no way
 * to message the creator from here (spec: no buyer-to-creator DMs). Asked from the server on
 * every open; marks the newest message read. A lapsed member gets the server's reason and
 * Re-join instead of old messages.
 */
export function ChannelScreen() {
  const { slug = '' } = useLocalSearchParams<{ slug: string }>();
  const { colors } = useTheme();
  const messages = useChannelMessages(slug);
  const channels = useChannels();
  const store = channels.data?.pages
    .flatMap((p) => p.data)
    .find((c) => c.store.slug === slug)?.store;
  const markRead = useMarkChannelRead(slug);
  const items = messages.data?.pages.flatMap((p) => p.data) ?? [];
  const readOnlyLine = messages.data?.pages[0]?.readOnlyLine ?? null;
  const newest = items[items.length - 1]?.id ?? null;
  const marked = useRef<string | null>(null);

  useEffect(() => {
    if (!newest || marked.current === newest) return;
    marked.current = newest;
    markRead.mutate(newest);
  }, [newest, markRead]);

  let body;
  if (messages.isPending) {
    body = (
      <View className="gap-3 px-5 py-4" testID="channel-loading" accessibilityLabel="Loading">
        <Skeleton className="h-20 w-4/5" />
        <Skeleton className="h-16 w-3/5" />
      </View>
    );
  } else if (messages.isError) {
    const lock = postLockOf(messages.error);
    body = lock ? (
      <EmptyState
        icon="lock-closed-outline"
        title={copy.fanPosts.lapsedTitle}
        description={lock.message}
        actionLabel={lock.action ? postActionLabel(lock.action) : undefined}
        onAction={
          lock.action && lock.storeSlug
            ? () => runPostAction(lock.action!, lock.storeSlug!, `/channels/${slug}`)
            : undefined
        }
        testID="channel-locked"
      />
    ) : (
      <ErrorState
        variant={isOfflineError(messages.error) ? 'offline' : 'error'}
        message={errorMessage(messages.error)}
        onRetry={() => void messages.refetch()}
        retrying={messages.isRefetching}
        testID="channel-error"
      />
    );
  } else if (items.length === 0) {
    body = (
      <EmptyState
        icon="megaphone-outline"
        title={copy.channels.noMessages}
        description={copy.channels.noMessagesBody}
        testID="channel-empty"
      />
    );
  } else {
    body = (
      <FlatList
        testID="channel-messages"
        inverted
        data={[...items].reverse()}
        keyExtractor={(m) => m.id}
        contentContainerClassName="gap-3 px-5 py-4"
        renderItem={({ item }) => <MessageCard m={item} />}
        onEndReached={() => {
          if (messages.hasNextPage && !messages.isFetchingNextPage) void messages.fetchNextPage();
        }}
      />
    );
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="channel">
      <ItemHeader
        title={store?.name ?? copy.channels.folder}
        subtitle={copy.channels.subtitle}
        testID="channel-header"
      />
      <View className="flex-1">{body}</View>
      {readOnlyLine ? (
        // Where a composer would be: the server's words that only the creator posts here.
        <View
          className="flex-row items-center justify-center gap-2 border-t border-border px-5 py-4"
          testID="channel-read-only">
          <Ionicons
            name="megaphone-outline"
            size={16}
            color={colors.textMuted}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <Text className="text-body-sm text-text-muted">{readOnlyLine}</Text>
        </View>
      ) : null}
    </Screen>
  );
}

function MessageCard({ m }: { m: ChannelMessage }) {
  return (
    <Card className="max-w-4/5 gap-2" testID={`channel-message-${m.id}`}>
      <Text selectable className="text-body text-text">
        {m.body}
      </Text>
      {m.link ? (
        <Button
          label={copy.channels.openLink}
          size="sm"
          variant="secondary"
          onPress={() => void WebBrowser.openBrowserAsync(m.link!)}
          accessibilityHint={m.link}
          testID={`channel-message-${m.id}-link`}
        />
      ) : null}
      <Text className="text-caption text-text-muted">{listTime(m.sentAt)}</Text>
    </Card>
  );
}
