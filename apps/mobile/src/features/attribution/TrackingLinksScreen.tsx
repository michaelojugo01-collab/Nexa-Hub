import Ionicons from '@expo/vector-icons/Ionicons';
import type { TrackingLink } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  Screen,
  SegmentedControl,
  Skeleton,
  Text,
} from '@/components';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { longDate } from '@/features/earnings/earnings-ui';
import { formatValue } from '@/features/analytics/format';
import { RangeBar } from '@/features/analytics/RangeBar';
import { useRangeQuery } from '@/features/analytics/range-store';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { CreateTrackingLinkSheet } from './CreateTrackingLinkSheet';
import { useTrackingLinks } from './use-tracking-links';

type Tab = 'active' | 'archived';

/** One figure on a link row: the server's number, formatted. */
export function LinkStat({
  label,
  value,
  estimated = false,
  testID,
}: {
  label: string;
  value: string;
  estimated?: boolean;
  testID?: string;
}) {
  return (
    <View className="flex-1 gap-1" testID={testID}>
      <Text className="font-display text-overline uppercase text-text-muted">{label}</Text>
      <Text className="text-body-lg text-text" numberOfLines={1}>
        {value}
      </Text>
      {estimated ? <Text className="text-caption text-text-muted">{copy.estimated}</Text> : null}
    </View>
  );
}

function LinkRow({ link, hidden }: { link: TrackingLink; hidden: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/seller/links/[id]', params: { id: link.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${link.name}, ${link.stats.orders} orders`}
      testID={`tracking-link-${link.id}`}
      className="mx-5 gap-3 rounded-md border border-border bg-surface p-4 active:bg-surface-muted">
      <View className="flex-row items-center gap-2">
        <View className="flex-1 gap-1">
          <Text className="font-display text-subheading uppercase text-text" numberOfLines={1}>
            {link.name}
          </Text>
          <Text className="text-body-sm text-text-muted" numberOfLines={1}>
            {link.target.kind === 'store' ? copy.forStore : link.target.title}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} accessible={false} />
      </View>
      <View className="flex-row gap-3">
        <LinkStat label={copy.clicks} value={formatValue(link.stats.clicks, 'count')} estimated />
        <LinkStat label={copy.orders} value={formatValue(link.stats.orders, 'count')} />
        <LinkStat
          label={copy.revenue}
          value={formatValue(link.stats.revenue.amountKobo, 'kobo', hidden)}
        />
      </View>
      {link.archivedAt ? (
        <Badge
          label={copy.archivedOn(longDate(link.archivedAt))}
          variant="neutral"
          icon="archive-outline"
          className="self-start"
        />
      ) : null}
    </Pressable>
  );
}

/** /seller/links: named links with clicks (estimated) and orders (exact). R6, proposed. */
export function TrackingLinksScreen() {
  const on = useFeatureFlag('vendorAnalytics');
  const params = useLocalSearchParams<{ create?: string; product?: string }>();
  const [tab, setTab] = useState<Tab>('active');
  const [creating, setCreating] = useState(params.create === '1');
  const range = useRangeQuery();
  const hidden = useHideAmounts((s) => s.hidden);
  const links = useTrackingLinks(tab === 'archived', range);
  const items = links.data?.pages.flatMap((p) => p.data) ?? [];

  useEffect(() => {
    if (links.isRefetchError) toast.show(copy.refreshFailed, 'error');
  }, [links.isRefetchError]);

  const header = (
    <View className="gap-3 pb-3">
      <View className="flex-row items-center gap-2 px-5 py-2">
        <IconButton
          icon="arrow-back"
          accessibilityLabel={copy.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/store'))}
          className="-ml-3"
          testID="tracking-links-back"
        />
        <Text
          className="flex-1 font-display text-title uppercase text-text"
          accessibilityRole="header">
          {copy.title}
        </Text>
      </View>
      {on ? (
        <>
          <Text className="px-5 text-body text-text-muted">{copy.intro}</Text>
          <RangeBar comparable={false} testID="tracking-links-range" />
          <View className="px-5">
            <SegmentedControl
              options={[
                { value: 'active', label: copy.tabs.active },
                { value: 'archived', label: copy.tabs.archived },
              ]}
              value={tab}
              onChange={setTab}
              testID="tracking-links-tabs"
            />
          </View>
        </>
      ) : null}
    </View>
  );

  if (!on) {
    return (
      <Screen testID="tracking-links" edges={['top', 'bottom']} padded={false}>
        {header}
        <EmptyState
          className="flex-1"
          icon="link-outline"
          title={copy.unavailable}
          testID="tracking-links-unavailable"
        />
      </Screen>
    );
  }

  return (
    <Screen
      testID="tracking-links"
      edges={['top', 'bottom']}
      padded={false}
      footer={
        <Button
          label={copy.newLink}
          onPress={() => setCreating(true)}
          fullWidth
          testID="tracking-links-new"
        />
      }>
      <FlatList
        data={links.isPending || (links.error && !items.length) ? [] : items}
        keyExtractor={(l) => l.id}
        ListHeaderComponent={header}
        contentContainerClassName="gap-3 pb-8"
        renderItem={({ item }) => <LinkRow link={item} hidden={hidden} />}
        onRefresh={() => void links.refetch()}
        refreshing={links.isRefetching && !links.isFetchingNextPage}
        onEndReached={() => {
          if (links.hasNextPage && !links.isFetchingNextPage) void links.fetchNextPage();
        }}
        ListEmptyComponent={
          links.isPending ? (
            <View className="gap-3 px-5" testID="tracking-links-loading">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-28 w-full" />
              ))}
            </View>
          ) : links.error ? (
            <ErrorState
              variant={isOfflineError(links.error) ? 'offline' : 'error'}
              message={errorMessage(links.error)}
              onRetry={() => void links.refetch()}
              testID="tracking-links-error"
            />
          ) : (
            <EmptyState
              icon="link-outline"
              title={tab === 'active' ? copy.empty.active : copy.empty.archived}
              description={tab === 'active' ? copy.empty.activeBody : undefined}
              testID="tracking-links-empty"
            />
          )
        }
        ListFooterComponent={
          items.length ? (
            <View className="gap-1 px-5 pt-2">
              <Text className="text-caption text-text-muted">{copy.exactNote}</Text>
              <Text className="text-caption text-text-muted">{copy.clicksNote}</Text>
            </View>
          ) : undefined
        }
      />
      <CreateTrackingLinkSheet
        visible={creating}
        onClose={() => setCreating(false)}
        productSlug={params.product ?? null}
      />
    </Screen>
  );
}
