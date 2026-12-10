import Ionicons from '@expo/vector-icons/Ionicons';
import {
  CHAT_MESSAGE_MAX,
  CHAT_PHOTOS_MAX,
  CHAT_UNSEND_MINUTES,
  type ChatMessage,
} from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  View,
  TextInput,
} from 'react-native';
import { spacing } from '@nexa/ui';

import { Avatar, Button, ErrorState, Screen, Sheet, Skeleton, Text } from '@/components';
import { pickEvidence } from '@/features/disputes/evidence-upload';
import type { PreparedImage } from '@/features/stores/images/prepare-image';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { ChatInfoSheet } from './ChatInfoSheet';
import { dayLabel, withinUnsendWindow } from './chat-ui';
import { copy } from './copy';
import { MessageBubble, PendingBubble } from './MessageBubble';
import { retry, retryOffline, sendMessage, useOutbox } from './outbox';
import { ReportChatSheet, type ReportTarget } from './ReportChatSheet';
import { refreshChat, useConversation, useMessages, useOpenChat } from './use-chat';

type Row =
  | { kind: 'message'; key: string; m: ChatMessage; tail: boolean }
  | { kind: 'pending'; key: string; id: string }
  | { kind: 'day'; key: string; label: string };

/** /chat/[id] — one chat. Optional `productId` / `orderId` attach a card to the next message. */
export function ChatScreen() {
  const params = useLocalSearchParams<{ id: string; productId?: string; orderId?: string }>();
  const id = params.id;
  const { colors } = useTheme();
  const online = useOnline();
  const conv = useConversation(id);
  const messages = useMessages(id);
  const outboxAll = useOutbox((s) => s.items);
  const outbox = useMemo(() => outboxAll.filter((p) => p.conversationId === id), [outboxAll, id]);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<PreparedImage[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [card, setCard] = useState<{ productId?: string; orderId?: string } | null>(
    params.productId || params.orderId
      ? { productId: params.productId, orderId: params.orderId }
      : null,
  );
  const [info, setInfo] = useState(false);
  const [menu, setMenu] = useState<ChatMessage | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);

  // Which chat is open (a push for it shows no toast).
  useEffect(() => {
    useOpenChat.setState({ id });
    return () => useOpenChat.setState({ id: null });
  }, [id]);

  // Back online: send what was waiting.
  useEffect(() => {
    if (online) void retryOffline();
  }, [online]);

  const all = useMemo(() => messages.data?.pages.flatMap((p) => p.data) ?? [], [messages.data]);
  const newestTheirs = all.find((m) => !m.fromMe);
  const lastRead = useRef<string | null>(null);
  useEffect(() => {
    if (!newestTheirs || lastRead.current === newestTheirs.id) return;
    lastRead.current = newestTheirs.id;
    void api
      .markConversationRead(id, newestTheirs.id)
      .then((counts) => {
        queryClient.setQueryData(queryKeys.chatUnread, counts);
        void queryClient.invalidateQueries({ queryKey: ['chat', 'list'] });
      })
      .catch(() => undefined);
  }, [id, newestTheirs]);

  const unsend = useMutation({
    mutationFn: (messageId: string) => api.unsendMessage(messageId),
    onSuccess: () => {
      setMenu(null);
      refreshChat(id);
    },
    onError: (e) => toast.show(errorMessage(e), 'error'),
  });
  const respond = useMutation({
    mutationFn: async (what: 'accept' | 'decline' | 'block') => {
      if (what === 'accept') return api.acceptConversation(id);
      if (what === 'decline') return api.declineConversation(id);
      return api.blockUser(conv.data!.other.userId);
    },
    onSuccess: (_r, what) => {
      refreshChat(id);
      if (what !== 'accept') {
        if (router.canGoBack()) router.back();
        else router.replace('/messages');
      }
    },
    onError: (e) => toast.show(errorMessage(e), 'error'),
  });

  // Newest first (the list is inverted): pending, then messages, with day labels.
  const rows: Row[] = useMemo(() => {
    const sentIds = new Set(all.map((m) => m.clientMessageId).filter(Boolean));
    const pending = outbox.filter((p) => !sentIds.has(p.clientMessageId));
    const out: Row[] = [...pending]
      .reverse()
      .map((p) => ({ kind: 'pending', key: p.clientMessageId, id: p.clientMessageId }));
    for (let i = 0; i < all.length; i++) {
      const m = all[i]!;
      // The newest message of a run from one person (same day) gets the tail corner.
      const newer = all[i - 1];
      const tail = newer
        ? newer.fromMe !== m.fromMe || dayLabel(newer.createdAt) !== dayLabel(m.createdAt)
        : !(m.fromMe && pending.length > 0);
      out.push({ kind: 'message', key: m.id, m, tail });
      const older = all[i + 1];
      const label = dayLabel(m.createdAt);
      if (!older || dayLabel(older.createdAt) !== label)
        out.push({ kind: 'day', key: `day-${m.id}`, label });
    }
    return out;
  }, [all, outbox]);

  const c = conv.data;
  if (!c) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="chat-screen">
        <Header title="" onInfo={undefined} />
        {conv.isPending ? (
          <View className="gap-3 px-5 py-4" testID="chat-loading">
            <Skeleton className="h-12 w-2/3" />
            <Skeleton className="ml-auto h-12 w-1/2" />
          </View>
        ) : (
          <ErrorState
            variant={isOfflineError(conv.error) ? 'offline' : 'error'}
            message={isOfflineError(conv.error) ? undefined : errorMessage(conv.error)}
            onRetry={() => void conv.refetch()}
            testID="chat-error"
          />
        )}
      </Screen>
    );
  }

  const name = c.other.store ? c.other.store.name : c.other.displayName;
  const newestMine = all.find((m) => m.fromMe && m.status !== 'removed');
  const isRequestForMe = c.folder === 'requests';
  const over = text.trim().length - CHAT_MESSAGE_MAX;
  const canSend =
    c.canSend &&
    !isRequestForMe &&
    over <= 0 &&
    (text.trim().length > 0 || photos.length > 0 || !!card);

  async function addPhoto() {
    setPhotoError(null);
    if (photos.length >= CHAT_PHOTOS_MAX) return;
    const picked = await pickEvidence();
    if (picked.status === 'picked') setPhotos((p) => [...p, picked.image]);
    else if (picked.status === 'failed') setPhotoError(picked.error.message);
  }

  function send() {
    void sendMessage({
      conversationId: id,
      text: text.trim() || null,
      photos: photos.map((image) => ({ image, uploadId: null })),
      productId: card?.productId ?? null,
      orderId: card?.orderId ?? null,
    });
    setText('');
    setPhotos([]);
    setCard(null);
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="chat-screen">
      <Header
        title={name}
        subtitle={
          c.other.store ? copy.chat.storeLabel : c.other.username ? `@${c.other.username}` : null
        }
        avatar={<Avatar name={name} uri={c.other.avatarUrl} size="sm" />}
        onInfo={() => setInfo(true)}
      />
      {!online ? (
        <Text className="bg-warning-bg px-5 py-2 text-xs text-text" testID="chat-offline">
          {copy.chat.offline}
        </Text>
      ) : null}
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {messages.isPending ? (
          <View className="flex-1 gap-3 px-5 py-4" testID="chat-messages-loading">
            <Skeleton className="h-12 w-2/3" />
            <Skeleton className="ml-auto h-12 w-1/2" />
          </View>
        ) : (
          <FlatList
            testID="chat-messages"
            inverted
            data={rows}
            keyExtractor={(r) => r.key}
            renderItem={({ item }) => {
              if (item.kind === 'day') {
                return (
                  <Text
                    className="py-2 text-center text-xs text-text-subtle"
                    testID={`chat-day-${item.label}`}>
                    {item.label}
                  </Text>
                );
              }
              if (item.kind === 'pending') {
                const p = outbox.find((x) => x.clientMessageId === item.id);
                return p ? (
                  <PendingBubble p={p} onRetry={() => void retry(p.clientMessageId)} />
                ) : null;
              }
              return (
                <MessageBubble
                  m={item.m}
                  tail={item.tail}
                  showStatus={item.m.id === newestMine?.id}
                  buyerSide={!!c.other.store}
                  onLongPress={() => setMenu(item.m)}
                  onReportFlag={() => setReport({ type: 'message', id: item.m.id })}
                />
              );
            }}
            onEndReached={() => {
              if (messages.hasNextPage && !messages.isFetchingNextPage)
                void messages.fetchNextPage();
            }}
            onEndReachedThreshold={0.3}
            ListFooterComponent={
              messages.isFetchingNextPage ? (
                <Text className="py-2 text-center text-xs text-text-muted">
                  {copy.chat.loadingOlder}
                </Text>
              ) : undefined
            }
            contentContainerStyle={{ paddingVertical: spacing[2] }}
          />
        )}

        {isRequestForMe ? (
          <View className="gap-2 border-t border-border p-4" testID="chat-request-bar">
            <Text className="text-sm text-text">
              {copy.chat.requestNotice(c.other.displayName)}
            </Text>
            <View className="flex-row gap-2">
              <Button
                label={copy.chat.accept}
                className="flex-1"
                onPress={() => respond.mutate('accept')}
                testID="chat-request-accept"
              />
              <Button
                label={copy.chat.decline}
                variant="secondary"
                className="flex-1"
                onPress={() => respond.mutate('decline')}
                testID="chat-request-decline"
              />
              <Button
                label={copy.chat.block}
                variant="ghost"
                onPress={() => respond.mutate('block')}
                testID="chat-request-block"
              />
            </View>
          </View>
        ) : c.blockedByMe ? (
          <View className="gap-2 border-t border-border p-4" testID="chat-blocked-bar">
            <Text className="text-sm text-text">{copy.chat.blockedNotice}</Text>
            <Button
              label={copy.chat.unblock}
              variant="secondary"
              onPress={() => setInfo(true)}
              testID="chat-unblock"
            />
          </View>
        ) : (
          <View className="gap-2 border-t border-border px-3 py-2">
            {c.request?.fromMe && c.request.messagesLeft !== null && c.canSend ? (
              <Text className="text-xs text-text-muted" testID="chat-pending-notice">
                {copy.chat.pendingNotice(c.request.messagesLeft)}
              </Text>
            ) : null}
            {!c.canSend && c.cannotSendReason ? (
              <Text className="text-xs text-text-muted" testID="chat-cannot-send">
                {c.cannotSendReason}
              </Text>
            ) : null}
            {card ? (
              <View
                className="flex-row items-center gap-2 rounded-md bg-surface-muted px-3 py-2"
                testID="chat-card-chip">
                <Ionicons
                  name={card.orderId ? 'receipt-outline' : 'pricetag-outline'}
                  size={16}
                  color={colors.text}
                />
                <Text className="flex-1 text-xs text-text" numberOfLines={1}>
                  {card.orderId ? copy.chat.orderCard : copy.chat.viewProduct}
                </Text>
                <Pressable
                  onPress={() => setCard(null)}
                  accessibilityRole="button"
                  accessibilityLabel={copy.chat.removeAttachment}
                  hitSlop={16}
                  testID="chat-card-remove">
                  <Ionicons name="close" size={16} color={colors.textMuted} />
                </Pressable>
              </View>
            ) : null}
            {photos.length ? (
              <View className="flex-row gap-2">
                {photos.map((ph, i) => (
                  <Pressable
                    key={ph.uri + i}
                    onPress={() => setPhotos((p) => p.filter((_, j) => j !== i))}
                    accessibilityRole="button"
                    accessibilityLabel={copy.chat.removeAttachment}>
                    <View className="h-14 w-14 overflow-hidden rounded-sm">
                      <Image source={{ uri: ph.uri }} style={StyleSheet.absoluteFill} />
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {photoError ? (
              <Text className="text-xs text-error" testID="chat-photo-error">
                {photoError}
              </Text>
            ) : null}
            {over > 0 ? (
              <Text className="text-xs text-error" testID="chat-too-long">
                {copy.chat.tooLong(over)}
              </Text>
            ) : null}
            <View className="flex-row items-end gap-2">
              <Pressable
                onPress={() => void addPhoto()}
                disabled={!c.canSend}
                accessibilityRole="button"
                accessibilityLabel={copy.chat.addPhoto}
                testID="chat-add-photo"
                hitSlop={4}
                className="h-10 w-10 items-center justify-center">
                <Ionicons
                  name="image-outline"
                  size={24}
                  color={c.canSend ? colors.text : colors.textSubtle}
                />
              </Pressable>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder={copy.chat.placeholder}
                placeholderTextColor={colors.textSubtle}
                editable={c.canSend}
                multiline
                accessibilityLabel={copy.chat.placeholder}
                testID="chat-input"
                className="max-h-32 min-h-10 flex-1 rounded-xl border border-border bg-surface px-4 py-2 text-base text-text"
              />
              <Pressable
                onPress={send}
                disabled={!canSend}
                accessibilityRole="button"
                accessibilityLabel={copy.chat.send}
                accessibilityState={{ disabled: !canSend }}
                testID="chat-send"
                hitSlop={4}
                className={
                  canSend
                    ? 'h-10 w-10 items-center justify-center rounded-full bg-primary'
                    : 'h-10 w-10 items-center justify-center rounded-full bg-surface-muted'
                }>
                <Ionicons
                  name="arrow-up"
                  size={20}
                  color={canSend ? colors.textInverse : colors.textSubtle}
                />
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      <ChatInfoSheet
        c={c}
        visible={info}
        onClose={() => setInfo(false)}
        onReport={() => {
          setInfo(false);
          setReport({ type: 'user', id: c.other.userId });
        }}
      />
      <ReportChatSheet target={report} onClose={() => setReport(null)} />
      <Sheet
        visible={!!menu}
        onClose={() => setMenu(null)}
        title={copy.chat.messageMenu}
        testID="message-menu">
        <View className="gap-2 pb-2">
          {menu?.text ? (
            <Button
              label={copy.chat.copy}
              variant="secondary"
              onPress={async () => {
                await Clipboard.setStringAsync(menu.text!);
                setMenu(null);
                toast.show(copy.chat.copied, 'success');
              }}
              testID="message-menu-copy"
            />
          ) : null}
          {menu?.fromMe &&
          menu.status !== 'removed' &&
          withinUnsendWindow(menu.createdAt, CHAT_UNSEND_MINUTES) ? (
            <Button
              label={copy.chat.unsend}
              variant="secondary"
              onPress={() => unsend.mutate(menu.id)}
              loading={unsend.isPending}
              testID="message-menu-unsend"
            />
          ) : null}
          {menu && !menu.fromMe ? (
            <Button
              label={copy.chat.report}
              variant="ghost"
              onPress={() => {
                setReport({ type: 'message', id: menu.id });
                setMenu(null);
              }}
              testID="message-menu-report"
            />
          ) : null}
        </View>
      </Sheet>
    </Screen>
  );
}

function Header({
  title,
  subtitle,
  avatar,
  onInfo,
}: {
  title: string;
  subtitle?: string | null;
  avatar?: ReactNode;
  onInfo?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      className="flex-row items-center gap-3 border-b border-border px-5 py-2"
      testID="chat-header">
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/messages'))}
        accessibilityRole="button"
        accessibilityLabel={copy.chat.back}
        hitSlop={12}
        testID="chat-back">
        <Ionicons name="arrow-back" size={24} color={colors.text} />
      </Pressable>
      {avatar}
      <View className="flex-1">
        <Text className="text-base font-display text-text" numberOfLines={1} testID="chat-title">
          {title}
        </Text>
        {subtitle ? <Text className="text-xs text-text-muted">{subtitle}</Text> : null}
      </View>
      {onInfo ? (
        <Pressable
          onPress={onInfo}
          accessibilityRole="button"
          accessibilityLabel={copy.chat.info}
          hitSlop={12}
          testID="chat-info-open">
          <Ionicons name="information-circle-outline" size={24} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}
