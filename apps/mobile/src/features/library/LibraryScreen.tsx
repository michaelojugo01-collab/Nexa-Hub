import { spacing } from '@nexa/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { LibraryItem, LibraryTab } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Pressable, View } from 'react-native';

import {
  Appear,
  EmptyState,
  ErrorState,
  Input,
  RefreshControl,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { useEntrance } from '@/lib/motion/use-entrance';
import { isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { copy as bundleCopy } from '@/features/bundles/copy';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';
import { useGuideScreen, useTipWhen } from '@/features/guidance/guide';
import { GuideTarget } from '@/features/guidance/GuideTarget';

import {
  downloadedItems,
  purgeBlockedDownloads,
  refreshDownloadSnapshot,
  useDownloadStore,
} from './downloads';
import { MembershipAlerts } from '@/features/memberships/MembershipAlerts';
import { SubscriptionsList } from '@/features/memberships/SubscriptionsList';
import { LibraryItemRow } from './LibraryItemRow';
import { AnnouncementCard } from '@/features/guidance/AnnouncementCard';
import { WaitingReviewPrompt } from '@/features/reviews/ReviewPromptCard';
import { LibraryItemSheet } from './LibraryItemSheet';
import { ReportSheet } from './ReportSheet';
import { startTiming } from './timing';
import { prefetchContentAccess } from './use-content-access';
import { useLibrary } from './use-library';

type Row =
  | { kind: 'item'; key: string; item: LibraryItem; nested: boolean }
  | { kind: 'bundle'; key: string; orderId: string; title: string; count: number; open: boolean };

const itemRow = (item: LibraryItem, nested = false): Row => ({
  kind: 'item',
  key: item.id,
  item,
  nested,
});

/**
 * R1: one row per bundle purchase (at its first item's place in the server's order), with its
 * items under it when open. Nothing is re-ranked or filtered: every item is still listed.
 */
function groupBundles(items: LibraryItem[], expanded: string[]): Row[] {
  const groups = new Map<string, LibraryItem[]>();
  for (const i of items) {
    if (!i.bundle) continue;
    groups.set(i.bundle.orderId, [...(groups.get(i.bundle.orderId) ?? []), i]);
  }
  const rows: Row[] = [];
  const done = new Set<string>();
  for (const i of items) {
    if (!i.bundle) {
      rows.push(itemRow(i));
      continue;
    }
    const orderId = i.bundle.orderId;
    if (done.has(orderId)) continue;
    done.add(orderId);
    const members = groups.get(orderId) ?? [i];
    const open = expanded.includes(orderId);
    rows.push({
      kind: 'bundle',
      key: `bundle-${orderId}`,
      orderId,
      title: i.bundle.title,
      count: members.length,
      open,
    });
    if (open) members.forEach((m) => rows.push(itemRow(m, true)));
  }
  return rows;
}

function BundleGroupRow({
  title,
  count,
  open,
  onToggle,
  testID,
}: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${title}, ${bundleCopy.library.from(count)}`}
      accessibilityHint={open ? bundleCopy.library.collapse : bundleCopy.library.expand}
      className="min-h-12 flex-row items-center gap-3 border-b border-border px-5 py-3"
      testID={testID}>
      <View className="h-16 w-16 items-center justify-center rounded-md bg-surface-muted">
        <Ionicons name="albums-outline" size={26} color={colors.text} />
      </View>
      <View className="flex-1">
        <Text className="font-display text-label text-text" numberOfLines={2}>
          {title}
        </Text>
        <Text className="text-caption text-text-muted">{bundleCopy.library.from(count)}</Text>
      </View>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
    </Pressable>
  );
}

/** How many items get their access warmed up when the library loads. */
const PREFETCH = 3;

/**
 * The buyer's library: Products, plus Subscriptions (R3) and Services (R9) behind flags.
 * Offline it shows only what is downloaded on this phone.
 */
export function LibraryScreen() {
  const { colors } = useTheme();
  const online = useOnline();
  const subscriptions = useFeatureFlag('memberships');
  const services = useFeatureFlag('servicesTab');
  const [tab, setTab] = useState<LibraryTab>('products');
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim(), 300);
  const library = useLibrary(tab, q, tab !== 'subscriptions');
  const entrance = useEntrance(library.data !== undefined);
  const [sheetItem, setSheetItem] = useState<LibraryItem | null>(null);
  const [reportItem, setReportItem] = useState<LibraryItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const bundlesOn = useFeatureFlag('bundles');
  const [expanded, setExpanded] = useState<string[]>([]);
  useDownloadStore((s) => s.entries); // re-render when downloads change

  const items = useMemo(() => library.data?.pages.flatMap((p) => p.data) ?? [], [library.data]);
  const offline = !online || (library.isError && isOfflineError(library.error) && !items.length);

  // Warm up access for the first few items, keep offline snapshots current, and remove the
  // files of refunded or expired items.
  useEffect(() => {
    if (!items.length) return;
    purgeBlockedDownloads(items);
    for (const item of items) refreshDownloadSnapshot(item);
    if (q) return;
    items
      .filter((i) => i.status === 'active' && i.contentKind !== 'link')
      .slice(0, PREFETCH)
      .forEach((i) => void prefetchContentAccess(i.id));
  }, [items, q]);

  // Background refresh failed but we still have data: keep it, say so.
  useEffect(() => {
    if (library.isRefetchError && items.length)
      toast.show('Couldn’t refresh your library.', 'error');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library.isRefetchError]);

  const tabs: { key: LibraryTab; label: string }[] = [
    { key: 'products', label: 'Products' },
    ...(subscriptions ? [{ key: 'subscriptions' as const, label: 'Subscriptions' }] : []),
    ...(services ? [{ key: 'services' as const, label: 'Services' }] : []),
  ];

  function open(item: LibraryItem) {
    setSheetItem(null);
    startTiming(`Open ${item.contentKind}`);
    router.push(`/library/${item.id}`);
  }

  const offlineItems = offline ? (downloadedItems() as LibraryItem[]) : [];
  const shown = offline ? offlineItems : items;
  // R1: items bought in one bundle sit under one expandable row (only while the flag is on).
  const rows = useMemo(
    () => (bundlesOn && !offline ? groupBundles(shown, expanded) : shown.map((i) => itemRow(i))),
    [bundlesOn, offline, shown, expanded],
  );
  // Guidance: "Your purchases live here" on the first item.
  const visit = useGuideScreen('library');
  useTipWhen(visit, 'library-first-item', !offline && !q && shown.length > 0);

  let empty: ReactElement | null = null;
  if (offline && !shown.length) {
    empty = (
      <ErrorState
        variant="offline"
        message="Nothing is downloaded on this phone yet. Connect to see your library."
        onRetry={() => void library.refetch()}
        testID="library-offline"
      />
    );
  } else if (!offline && library.isPending) {
    empty = (
      <View
        className="gap-3 px-5 pt-2"
        testID="library-loading"
        accessibilityLabel="Loading library">
        {[0, 1, 2, 3].map((i) => (
          <View key={i} className="flex-row gap-3">
            <Skeleton className="h-16 w-16" />
            <View className="flex-1 gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </View>
          </View>
        ))}
      </View>
    );
  } else if (!offline && library.isError && !items.length) {
    empty = (
      <ErrorState
        onRetry={() => void library.refetch()}
        retrying={library.isRefetching}
        testID="library-error"
      />
    );
  } else if (!shown.length) {
    empty =
      tab !== 'products' ? (
        <EmptyState
          icon={tab === 'subscriptions' ? 'repeat-outline' : 'briefcase-outline'}
          title={tab === 'subscriptions' ? 'No subscriptions yet' : 'No services yet'}
          description={
            tab === 'subscriptions'
              ? 'Memberships you join show up here.'
              : 'Services you book show up here.'
          }
          testID={`library-empty-${tab}`}
        />
      ) : q ? (
        <EmptyState
          icon="search-outline"
          title="No matches"
          description={`Nothing in your library matches “${q}”.`}
          testID="library-no-results"
        />
      ) : (
        <EmptyState
          icon="library-outline"
          title="Things you buy show up here"
          description="Ebooks, courses, music, templates and more open right here in the app."
          actionLabel="Discover"
          onAction={() => router.navigate('/discover')}
          testID="library-empty"
        />
      );
  }

  return (
    <Screen padded={false} edges={['top']} testID="library-screen">
      <View className="flex-row items-center gap-3 px-5 py-2">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={12}
          testID="library-back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text accessibilityRole="header" className="flex-1 text-xl font-display text-text">
          Library
        </Text>
        <Pressable
          onPress={() => router.push('/library/downloads')}
          accessibilityRole="button"
          accessibilityLabel="Downloads on this phone"
          hitSlop={8}
          testID="library-downloads">
          <Ionicons name="cloud-download-outline" size={24} color={colors.text} />
        </Pressable>
      </View>

      {offline ? (
        <Text
          className="mx-5 mb-2 rounded-md bg-surface-muted px-3 py-2 text-xs text-text-muted"
          testID="library-offline-banner">
          You’re offline. Showing what’s downloaded on this phone.
        </Text>
      ) : (
        <>
          <MembershipAlerts className="gap-2 px-5 pb-3" testID="library-membership-alerts" />
          {tabs.length > 1 ? (
            <View className="flex-row gap-2 px-5 pb-2" accessibilityRole="tablist">
              {tabs.map((t) => (
                <Pressable
                  key={t.key}
                  onPress={() => setTab(t.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === t.key }}
                  testID={`library-tab-${t.key}`}
                  className={
                    tab === t.key
                      ? 'rounded-full bg-primary px-5 py-2'
                      : 'rounded-full bg-surface-muted px-5 py-2'
                  }>
                  <Text
                    className={tab === t.key ? 'text-sm text-text-inverse' : 'text-sm text-text'}>
                    {t.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {tab === 'products' ? (
            <View className="px-5">
              <AnnouncementCard screen="library" className="pb-3" />
              <WaitingReviewPrompt className="pb-3" />
            </View>
          ) : null}
          {tab === 'products' ? (
            <View className="px-5 pb-2">
              <Input
                label="Search your library"
                value={search}
                onChangeText={setSearch}
                placeholder="Title or seller"
                returnKeyType="search"
                autoCorrect={false}
                testID="library-search"
              />
            </View>
          ) : null}
        </>
      )}

      {tab === 'subscriptions' && !offline ? (
        <View className="flex-1">
          <SubscriptionsList />
        </View>
      ) : empty ? (
        <View className="flex-1">{empty}</View>
      ) : (
        <FlashList<Row>
          testID="library-list"
          data={rows}
          keyExtractor={(row) => row.key}
          getItemType={(row) => row.kind}
          renderItem={({ item: row, index }) => (
            <Appear index={entrance(index)}>
              {row.kind === 'bundle' ? (
                <BundleGroupRow
                  title={row.title}
                  count={row.count}
                  open={row.open}
                  onToggle={() =>
                    setExpanded((e) =>
                      e.includes(row.orderId)
                        ? e.filter((x) => x !== row.orderId)
                        : [...e, row.orderId],
                    )
                  }
                  testID={`library-bundle-${row.orderId}`}
                />
              ) : index === 0 ? (
                <GuideTarget name="library-first-item">
                  <LibraryItemRow
                    item={row.item}
                    onPress={() => open(row.item)}
                    onMore={offline ? undefined : () => setSheetItem(row.item)}
                  />
                </GuideTarget>
              ) : (
                <View className={row.nested ? 'pl-6' : undefined}>
                  <LibraryItemRow
                    item={row.item}
                    onPress={() => open(row.item)}
                    onMore={offline ? undefined : () => setSheetItem(row.item)}
                  />
                </View>
              )}
            </Appear>
          )}
          onEndReached={() => {
            if (!offline && library.hasNextPage && !library.isFetchingNextPage) {
              void library.fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.5}
          refreshControl={
            offline ? undefined : (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={async () => {
                  setRefreshing(true);
                  await library.refetch();
                  setRefreshing(false);
                }}
              />
            )
          }
          ListFooterComponent={
            library.isFetchingNextPage ? (
              <View className="px-5 py-4" testID="library-more">
                <Skeleton className="h-16 w-full" />
              </View>
            ) : null
          }
          contentContainerStyle={{ paddingBottom: spacing[6] }}
        />
      )}

      <LibraryItemSheet
        item={sheetItem ? (items.find((i) => i.id === sheetItem.id) ?? sheetItem) : null}
        onClose={() => setSheetItem(null)}
        onOpen={open}
        onReport={(item) => {
          setSheetItem(null);
          setReportItem(item);
        }}
      />
      <ReportSheet
        visible={!!reportItem}
        onClose={() => setReportItem(null)}
        productId={reportItem?.product.id ?? ''}
        entitlementId={reportItem?.id ?? ''}
        existing={reportItem?.report}
        testID="library-report"
      />
    </Screen>
  );
}
