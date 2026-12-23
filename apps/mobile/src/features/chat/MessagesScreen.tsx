import { spacing } from '@nexa/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Conversation } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { Pressable, View } from 'react-native';

import {
  Appear,
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  RefreshControl,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { NEWEST_FIRST } from '@/lib/newest-first';
import { useEntrance } from '@/lib/motion/use-entrance';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';
import { useDotTip } from '@/features/guidance/guide';
import { TipCard } from '@/features/guidance/InlineTip';
import { AnnouncementCard } from '@/features/guidance/AnnouncementCard';
import { ChannelsList } from '@/features/memberships/ChannelsList';
import { copy as membershipCopy } from '@/features/memberships/copy';
import { useBroadcastOn, useChannels } from '@/features/memberships/use-broadcast';

import { copy } from './copy';
import { listTime } from './chat-ui';
import { refreshChat, useConversations } from './use-chat';

type Folder = 'chats' | 'requests' | 'creators';

/**
 * Messages tab: one-to-one chats, and message requests from people you haven't talked to.
 * R3 (behind `broadcast`): a "Creators" folder with the read-only updates of creators the
 * person is a member of. Nobody can reply there.
 */
export function MessagesScreen() {
  // The Messages tab's "New" dot: its card here says what the tab is; closing it ends both.
  const intro = useDotTip('messages-tab');
  const online = useOnline();
  const broadcastOn = useBroadcastOn();
  const [picked, setFolder] = useState<Folder>('chats');
  const folder: Folder = picked === 'creators' && !broadcastOn ? 'chats' : picked;
  const list = useConversations(folder === 'creators' ? 'chats' : folder);
  const channels = useChannels(broadcastOn);
  // How many creators have something new (the unread numbers are the server's).
  const creatorsWithNews =
    channels.data?.pages.flatMap((p) => p.data).filter((c) => c.unread > 0).length ?? 0;
  const folders: Folder[] = broadcastOn ? ['chats', 'requests', 'creators'] : ['chats', 'requests'];
  const requests = useConversations('requests');
  const [refreshing, setRefreshing] = useState(false);
  const [menu, setMenu] = useState<Conversation | null>(null);
  const items = list.data?.pages.flatMap((p) => p.data) ?? [];
  const entrance = useEntrance(list.data !== undefined);
  const requestCount = requests.data?.pages[0]?.data.length ?? 0;

  const update = useMutation({
    mutationFn: (v: { id: string; muted?: boolean; hidden?: boolean }) =>
      api.updateConversation(v.id, { muted: v.muted, hidden: v.hidden }),
    onSuccess: () => {
      setMenu(null);
      refreshChat();
    },
    onError: (e) => toast.show(errorMessage(e), 'error'),
  });

  let empty: ReactElement | null = null;
  if (list.isPending) {
    empty = (
      <View className="gap-3 px-5 pt-2" testID="chats-loading">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </View>
    );
  } else if (list.isError && !items.length) {
    const off = !online || isOfflineError(list.error);
    empty = (
      <ErrorState
        error={list.error}
        variant={off ? 'offline' : undefined}
        message={off ? undefined : copy.tab.error}
        onRetry={() => void list.refetch()}
        retrying={list.isRefetching}
        testID="chats-error"
      />
    );
  } else if (!items.length) {
    empty = (
      <EmptyState
        icon={folder === 'chats' ? 'chatbubbles-outline' : 'mail-unread-outline'}
        title={folder === 'chats' ? copy.tab.emptyTitle : copy.tab.requestsEmptyTitle}
        description={folder === 'chats' ? copy.tab.emptyBody : copy.tab.requestsEmptyBody}
        actionLabel={folder === 'chats' ? copy.tab.emptyAction : undefined}
        onAction={folder === 'chats' ? () => router.push('/discover') : undefined}
        testID="messages-empty"
      />
    );
  }

  return (
    <Screen padded={false} edges={['top']} testID="messages-screen">
      <View className="gap-3 px-5 pb-2 pt-4">
        <Text accessibilityRole="header" className="text-2xl font-display text-text">
          {copy.tab.title}
        </Text>
        {intro.show ? (
          <TipCard text={intro.text} onDismiss={intro.dismiss} testID="messages-intro-tip" />
        ) : (
          <AnnouncementCard screen="messages" />
        )}
        <View className="flex-row gap-2" accessibilityRole="tablist">
          {folders.map((f) => (
            <Pressable
              key={f}
              onPress={() => setFolder(f)}
              accessibilityRole="tab"
              accessibilityState={{ selected: folder === f }}
              testID={`messages-tab-${f}`}
              className={
                folder === f
                  ? 'flex-row items-center gap-1 rounded-full bg-primary px-5 py-2'
                  : 'flex-row items-center gap-1 rounded-full bg-surface-muted px-5 py-2'
              }>
              <Text className={folder === f ? 'text-sm text-text-inverse' : 'text-sm text-text'}>
                {f === 'chats'
                  ? copy.tab.chats
                  : f === 'requests'
                    ? copy.tab.requests
                    : membershipCopy.channels.folder}
              </Text>
              {f === 'creators' && creatorsWithNews > 0 ? (
                <View
                  className={
                    folder === f
                      ? 'min-w-5 items-center rounded-full bg-bg px-1.5'
                      : 'min-w-5 items-center rounded-full bg-primary px-1.5'
                  }
                  testID="messages-creators-count">
                  <Text
                    className={
                      folder === f
                        ? 'font-display text-caption text-text'
                        : 'font-display text-caption text-text-inverse'
                    }>
                    {creatorsWithNews}
                  </Text>
                </View>
              ) : null}
              {f === 'requests' && requestCount > 0 ? (
                <View
                  className={
                    folder === f
                      ? 'min-w-5 items-center rounded-full bg-bg px-1.5'
                      : 'min-w-5 items-center rounded-full bg-primary px-1.5'
                  }
                  testID="messages-requests-count">
                  <Text
                    className={
                      folder === f
                        ? 'font-display text-caption text-text'
                        : 'font-display text-caption text-text-inverse'
                    }>
                    {requestCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
        {list.isError && items.length ? (
          <Text className="text-xs text-text-muted" testID="chats-stale">
            {copy.tab.stale}
          </Text>
        ) : null}
      </View>
      {folder === 'creators' ? (
        <View className="flex-1">
          <ChannelsList />
        </View>
      ) : empty ? (
        <View className="flex-1">{empty}</View>
      ) : (
        <FlashList<Conversation>
          maintainVisibleContentPosition={NEWEST_FIRST}
          testID="chats-list"
          data={items}
          keyExtractor={(c) => c.id}
          renderItem={({ item, index }) => (
            <Appear index={entrance(index)}>
              <ConversationRow
                c={item}
                onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
                onLongPress={() => setMenu(item)}
              />
            </Appear>
          )}
          onEndReached={() => {
            if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await list.refetch();
                setRefreshing(false);
              }}
            />
          }
          contentContainerStyle={{ paddingBottom: spacing[6] }}
        />
      )}
      <Sheet
        visible={!!menu}
        onClose={() => setMenu(null)}
        title={copy.tab.rowMenu}
        testID="chat-row-menu">
        <View className="gap-2 pb-2">
          <Button
            label={menu?.muted ? copy.tab.unmute : copy.tab.mute}
            variant="secondary"
            onPress={() => menu && update.mutate({ id: menu.id, muted: !menu.muted })}
            testID="chat-row-mute"
          />
          <Button
            label={copy.tab.hide}
            variant="ghost"
            onPress={() => menu && update.mutate({ id: menu.id, hidden: true })}
            testID="chat-row-hide"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function ConversationRow({
  c,
  onPress,
  onLongPress,
}: {
  c: Conversation;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { colors } = useTheme();
  const name = c.other.store ? c.other.store.name : c.other.displayName;
  const unread = c.unreadCount > 0;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}${unread ? `, ${c.unreadCount} unread` : ''}`}
      accessibilityHint={copy.tab.rowMenu}
      testID={`chat-row-${c.id}`}
      className="flex-row items-center gap-3 px-5 py-3 active:opacity-80">
      <Avatar name={name} uri={c.other.avatarUrl} size="md" />
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-2">
          <Text
            className={
              unread ? 'flex-1 text-base font-display text-text' : 'flex-1 text-base text-text'
            }
            numberOfLines={1}>
            {name}
          </Text>
          {c.muted ? (
            <Ionicons
              name="notifications-off-outline"
              size={14}
              color={colors.textMuted}
              accessibilityLabel={copy.tab.muted}
            />
          ) : null}
          {c.lastMessage ? (
            <Text className="text-xs text-text-subtle">{listTime(c.lastMessage.createdAt)}</Text>
          ) : null}
        </View>
        <View className="flex-row items-center gap-2">
          <Text
            className={unread ? 'flex-1 text-sm text-text' : 'flex-1 text-sm text-text-muted'}
            numberOfLines={1}
            testID={`chat-row-${c.id}-preview`}>
            {c.lastMessage?.fromMe ? copy.tab.you : ''}
            {c.lastMessage?.preview ?? ''}
          </Text>
          {unread ? (
            <View
              className="min-w-5 items-center rounded-full bg-primary px-1.5"
              testID={`chat-row-${c.id}-unread`}>
              <Text className="text-xs font-display text-text-inverse">{c.unreadCount}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
