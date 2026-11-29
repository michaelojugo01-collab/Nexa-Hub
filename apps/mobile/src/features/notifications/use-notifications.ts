import type { NotificationPreferences, NotificationPreferencesUpdate } from '@nexa/api-contract';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';

/** GET /v1/notifications: the inbox, 20 per page. */
export function useInbox() {
  return useInfiniteQuery({
    queryKey: queryKeys.notificationList,
    queryFn: ({ pageParam }) => api.listNotifications({ cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** GET /v1/notifications/unread-count (proposed): the Messages tab badge. */
export function useUnreadCount(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.notificationUnread,
    queryFn: () => api.getUnreadNotificationCount(),
    select: (r) => r.count,
    enabled,
  });
}

export function refreshNotifications() {
  void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
}

/** Mark one as read; the server answers with the new count (kept in sync with the list). */
export async function markRead(id: string) {
  try {
    const { count } = await api.markNotificationRead(id);
    queryClient.setQueryData(queryKeys.notificationUnread, { count });
  } finally {
    refreshNotifications();
  }
}

export function useMarkAllRead() {
  return useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onSuccess: ({ count }) => {
      queryClient.setQueryData(queryKeys.notificationUnread, { count });
      refreshNotifications();
    },
    onError: (e) => toast.show(errorMessage(e), 'error'),
  });
}

/** GET /v1/notification-preferences (proposed) */
export function usePreferences() {
  return useQuery({
    queryKey: queryKeys.notificationPrefs,
    queryFn: () => api.getNotificationPreferences(),
  });
}

/** PATCH, optimistic: the switch moves at once and springs back with a toast on error. */
export function useUpdatePreferences() {
  return useMutation({
    mutationFn: (body: NotificationPreferencesUpdate) => api.updateNotificationPreferences(body),
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notificationPrefs });
      const before = queryClient.getQueryData<NotificationPreferences>(queryKeys.notificationPrefs);
      if (before) {
        queryClient.setQueryData<NotificationPreferences>(queryKeys.notificationPrefs, {
          hideAmounts: body.hideAmounts ?? before.hideAmounts,
          categories: before.categories.map((c) => ({
            ...c,
            channels: c.channels.map((ch) => {
              const change = body.changes?.find(
                (x) => x.category === c.category && x.channel === ch.channel,
              );
              return change ? { ...ch, enabled: change.enabled } : ch;
            }),
          })),
        });
      }
      return { before };
    },
    onError: (e, _body, ctx) => {
      if (ctx?.before) queryClient.setQueryData(queryKeys.notificationPrefs, ctx.before);
      toast.show(`${copy.prefs.saveFailed} ${errorMessage(e, '')}`.trim(), 'error');
    },
    onSuccess: (prefs) => queryClient.setQueryData(queryKeys.notificationPrefs, prefs),
  });
}
