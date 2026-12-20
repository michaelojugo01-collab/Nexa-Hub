import type {
  BroadcastCreate,
  ChannelMessagePage,
  ChannelPage,
  OwnBroadcastPage,
} from '@nexa/api-contract';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';

/**
 * R3 Part B: broadcast (creator → members, read only for fans). Who receives a message, how
 * many, unread counts and reads are the server's. There is no reply or DM path anywhere.
 */
export function useBroadcastOn() {
  const memberships = useFeatureFlag('memberships');
  const broadcast = useFeatureFlag('broadcast');
  return memberships && broadcast;
}

/** GET /v1/me/store/broadcasts: what the creator sent, with the server's reads. */
export function useMyBroadcasts() {
  const on = useBroadcastOn();
  return useInfiniteQuery({
    queryKey: queryKeys.myBroadcasts,
    queryFn: ({ pageParam }) => api.listMyBroadcasts(pageParam ? { cursor: pageParam } : {}),
    initialPageParam: null as string | null,
    getNextPageParam: (last: OwnBroadcastPage) => last.nextCursor,
    enabled: on,
  });
}

/** GET /v1/me/store/broadcasts/audience: "All 12 members", asked fresh for each choice. */
export function useBroadcastAudience(minTierId: string | null) {
  const on = useBroadcastOn();
  return useQuery({
    queryKey: queryKeys.broadcastAudience(minTierId),
    queryFn: () => api.previewBroadcastAudience(minTierId ? { minTierId } : {}),
    enabled: on,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

/** POST /v1/me/store/broadcasts with one Idempotency-Key per message. */
export function useSendBroadcast() {
  return useMutation({
    mutationFn: (v: { body: BroadcastCreate; key: string }) => api.sendBroadcast(v.body, v.key),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.myBroadcasts }),
  });
}

/** GET /v1/me/channels: the creators whose updates this fan gets, with the server's unread. */
export function useChannels(enabled = true) {
  const on = useBroadcastOn();
  return useInfiniteQuery({
    queryKey: queryKeys.channels,
    queryFn: ({ pageParam }) => api.listMyChannels(pageParam ? { cursor: pageParam } : {}),
    initialPageParam: null as string | null,
    getNextPageParam: (last: ChannelPage) => last.nextCursor,
    enabled: on && enabled,
  });
}

/**
 * GET /v1/channels/{slug}/messages: asked on every open and not kept afterwards, so a
 * lapsed member never sees old updates from the phone.
 */
export function useChannelMessages(slug: string) {
  const on = useBroadcastOn();
  return useInfiniteQuery({
    queryKey: queryKeys.channelMessages(slug),
    queryFn: ({ pageParam }) =>
      api.listChannelMessages(slug, pageParam ? { cursor: pageParam } : {}),
    initialPageParam: null as string | null,
    getNextPageParam: (last: ChannelMessagePage) => last.nextCursor,
    enabled: on && !!slug,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });
}

/** POST /v1/channels/{slug}/read: the server never moves it backwards. */
export function useMarkChannelRead(slug: string) {
  return useMutation({
    mutationFn: (lastReadMessageId: string) => api.markChannelRead(slug, { lastReadMessageId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.channels, exact: true }),
  });
}
