import { spacing } from '@nexa/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { AppNotification, NotificationCategory } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useState, type ComponentProps, type ReactElement } from 'react';
import { Pressable, View } from 'react-native';

import {
  Appear,
  Button,
  EmptyState,
  ErrorState,
  RefreshControl,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { NEWEST_FIRST } from '@/lib/newest-first';
import { useEntrance } from '@/lib/motion/use-entrance';
import { ItemHeader } from '@/features/library/ItemHeader';
import { isOfflineError } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';
import { useGuideScreen, useTipWhen } from '@/features/guidance/guide';
import { GuideTarget } from '@/features/guidance/GuideTarget';

import { copy } from './copy';
import { openTarget } from './targets';
import { markRead, useInbox, useMarkAllRead, useUnreadCount } from './use-notifications';

type IconName = ComponentProps<typeof Ionicons>['name'];

const icons: Record<NotificationCategory, IconName> = {
  sales: 'cash-outline',
  orders: 'bag-handle-outline',
  payouts: 'business-outline',
  disputes: 'flag-outline',
  security: 'shield-checkmark-outline',
  updates: 'sparkles-outline',
  messages: 'chatbubble-outline',
};

type Row =
  | { kind: 'header'; key: string; label: string }
  | { kind: 'item'; key: string; n: AppNotification };

function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = d.getTime();
  if (t >= startOfToday) return copy.inbox.today;
  if (t >= startOfToday - 86_400_000) return copy.inbox.yesterday;
  return copy.inbox.earlier;
}

function timeLabel(iso: string) {
  const d = new Date(iso);
  const label = dayLabel(iso);
  return label === copy.inbox.earlier
    ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** /notifications: the inbox, opened from the bell on Home (not the Messages tab, which is for chat). */
export function InboxScreen() {
  const online = useOnline();
  const inbox = useInbox();
  const unread = useUnreadCount(true).data ?? 0;
  const markAll = useMarkAllRead();
  const [refreshing, setRefreshing] = useState(false);
  const items = inbox.data?.pages.flatMap((p) => p.data) ?? [];
  // Guidance: "Choose what you hear about here" once the inbox has a few items.
  const visit = useGuideScreen('notifications');
  useTipWhen(visit, 'notification-prefs', items.length >= 3);
  const entrance = useEntrance(inbox.data !== undefined);

  const rows: Row[] = [];
  let last = '';
  for (const n of items) {
    const label = dayLabel(n.createdAt);
    if (label !== last) {
      rows.push({ kind: 'header', key: `h-${label}`, label });
      last = label;
    }
    rows.push({ kind: 'item', key: n.id, n });
  }

  let empty: ReactElement | null = null;
  if (inbox.isPending) {
    empty = (
      <View className="gap-3 px-5 pt-2" testID="inbox-loading">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </View>
    );
  } else if (inbox.isError && !items.length) {
    const off = !online || isOfflineError(inbox.error);
    empty = (
      <ErrorState
        error={inbox.error}
        variant={off ? 'offline' : undefined}
        message={off ? undefined : copy.inbox.error}
        onRetry={() => void inbox.refetch()}
        retrying={inbox.isRefetching}
        testID="inbox-error"
      />
    );
  } else if (!items.length) {
    empty = (
      <EmptyState
        icon="notifications-outline"
        title={copy.inbox.emptyTitle}
        description={copy.inbox.emptyBody}
        testID="inbox-empty"
      />
    );
  }

  const header = (
    <View className="gap-3 px-5 pb-2 pt-2">
      <View className="flex-row items-center justify-end">
        {unread > 0 ? (
          <Button
            label={copy.inbox.markAll}
            variant="ghost"
            size="sm"
            onPress={() => markAll.mutate()}
            loading={markAll.isPending}
            testID="inbox-mark-all"
          />
        ) : null}
      </View>
      {inbox.isError && items.length ? (
        <Text className="text-xs text-text-muted" testID="inbox-stale">
          {copy.inbox.stale}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen padded={false} edges={['top']} testID="notifications-screen">
      <ItemHeader
        title={copy.inbox.title}
        right={<SettingsButton />}
        testID="notifications-header"
      />
      {empty ? (
        <View className="flex-1">
          {header}
          {empty}
        </View>
      ) : (
        <FlashList<Row>
          maintainVisibleContentPosition={NEWEST_FIRST}
          testID="inbox-list"
          data={rows}
          ListHeaderComponent={header}
          keyExtractor={(r) => r.key}
          getItemType={(r) => r.kind}
          renderItem={({ item, index }) =>
            item.kind === 'header' ? (
              <Text
                className="px-5 pb-1 pt-3 text-xs font-display uppercase text-text-muted"
                testID={`inbox-day-${item.label.toLowerCase()}`}>
                {item.label}
              </Text>
            ) : (
              <Appear index={entrance(index)}>
                <InboxRow n={item.n} />
              </Appear>
            )
          }
          onEndReached={() => {
            if (inbox.hasNextPage && !inbox.isFetchingNextPage) void inbox.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await inbox.refetch();
                setRefreshing(false);
              }}
            />
          }
          contentContainerStyle={{ paddingBottom: spacing[6] }}
        />
      )}
    </Screen>
  );
}

function SettingsButton() {
  const { colors } = useTheme();
  return (
    <GuideTarget name="notifications-prefs">
      <Pressable
        onPress={() => router.push('/account/notifications')}
        accessibilityRole="button"
        accessibilityLabel={copy.inbox.settings}
        hitSlop={12}
        testID="inbox-settings">
        <Ionicons name="settings-outline" size={22} color={colors.text} />
      </Pressable>
    </GuideTarget>
  );
}

function InboxRow({ n }: { n: AppNotification }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        void markRead(n.id).catch(() => undefined);
        openTarget(n.target);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${n.read ? '' : `${copy.inbox.unread}. `}${n.title}. ${n.body}`}
      testID={`inbox-item-${n.id}`}
      className="flex-row gap-3 border-b border-border px-5 py-3 active:opacity-80">
      <View className="h-10 w-10 items-center justify-center rounded-full bg-surface-muted">
        <Ionicons name={icons[n.category]} size={18} color={colors.text} />
      </View>
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-2">
          <Text
            className={
              n.read ? 'flex-1 text-sm text-text' : 'flex-1 text-sm font-display text-text'
            }
            numberOfLines={1}
            testID={`inbox-item-${n.id}-title`}>
            {n.title}
          </Text>
          <Text className="text-xs text-text-subtle">{timeLabel(n.createdAt)}</Text>
        </View>
        <Text
          className="text-sm text-text-muted"
          numberOfLines={2}
          testID={`inbox-item-${n.id}-body`}>
          {n.body}
        </Text>
      </View>
      {!n.read ? (
        <View
          className="mt-1.5 h-2 w-2 rounded-full bg-primary"
          accessible={false}
          testID={`inbox-item-${n.id}-unread`}
        />
      ) : null}
    </Pressable>
  );
}
