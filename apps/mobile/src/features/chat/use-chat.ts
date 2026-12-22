import { useInfiniteQuery, useQuery, onlineManager } from '@tanstack/react-query';
import { create } from 'zustand';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';

/**
 * Chat reads. Until the real backend has a live connection (WebSocket/SSE), the open chat
 * asks for new messages every 3 s and the lists every 15 s (and on focus).
 */
export const CHAT_POLL_MS = 3000;
export const LIST_POLL_MS = 15_000;

/** Offline, a poll could only fail: it starts again after the refresh on reconnect. */
const pollWhileOnline = (ms: number) => () => (onlineManager.isOnline() ? ms : false);

export function useConversations(folder: 'chats' | 'requests') {
  return useInfiniteQuery({
    queryKey: queryKeys.conversationList(folder),
    queryFn: ({ pageParam }) => api.listConversations({ folder, cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: pollWhileOnline(LIST_POLL_MS),
  });
}

/** The Messages tab badge: unread chats plus pending requests (counted by the server). */
export function useChatUnread(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.chatUnread,
    queryFn: () => api.getChatUnreadCount(),
    select: (c) => c.chats + c.requests,
    enabled,
    refetchInterval: pollWhileOnline(LIST_POLL_MS),
  });
}

export function useConversation(id: string) {
  return useQuery({ queryKey: queryKeys.conversation(id), queryFn: () => api.getConversation(id) });
}

/** Messages, newest first, 30 per page; older pages as you scroll up. */
export function useMessages(id: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.messages(id),
    queryFn: ({ pageParam }) => api.listMessages(id, { cursor: pageParam, limit: 30 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: pollWhileOnline(CHAT_POLL_MS),
  });
}

export function useChatSettings() {
  return useQuery({ queryKey: queryKeys.chatSettings, queryFn: () => api.getChatSettings() });
}

export function useBlocks() {
  return useQuery({ queryKey: queryKeys.blocks, queryFn: () => api.listBlocks() });
}

/** Refresh everything chat shows (after a send, accept, block…). */
export function refreshChat(conversationId?: string) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.chat });
  if (conversationId) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
  }
}

/** Which chat is on screen (so a push for it doesn't also show a toast). */
export const useOpenChat = create<{ id: string | null }>(() => ({ id: null }));
