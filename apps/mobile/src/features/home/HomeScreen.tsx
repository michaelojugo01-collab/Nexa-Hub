import type { FeedItem, HomeSection } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { spacing } from '@nexa/ui';

import { Appear, Button, EmptyState, ErrorState, RefreshControl, Screen, Text } from '@/components';
import { NEWEST_FIRST } from '@/lib/newest-first';
import { useEntrance } from '@/lib/motion/use-entrance';
import { EventRail } from '@/features/events/event-ui';
import { CategoryTiles } from '@/features/discover/CategoryPills';
import { openCategory, openProduct, openStore } from '@/features/discover/navigation';
import { ProductRail } from '@/features/discover/ProductRail';
import { SectionHeader } from '@/features/discover/SectionHeader';
import { StoreRail } from '@/features/discover/StoreRail';
import { LibraryShortcut } from '@/features/library/LibraryShortcut';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { CartButton } from '@/features/cart/CartButton';
import { startAuth } from '@/features/auth/start-auth';
import { guestCopy } from '@/features/guest/copy';
import { isSeller } from '@/features/profile/is-seller';
import { SearchBarButton } from '@/features/search/SearchBarButton';
import { track } from '@/lib/analytics';
import { useDiscoverHome } from '@/lib/api/use-discover-home';
import { useOnline } from '@/lib/use-online';
import { DeletionBanner } from '@/features/privacy/DeletionBanner';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

import { isHomeEmpty, toHomeRows, type HomeRow } from './home-items';
import { HomeSkeleton } from './HomeSkeleton';
import { SellerStrip } from './SellerStrip';
import { WelcomeCard } from './WelcomeCard';
import { blockGuidance } from '@/lib/guidance/store';
import { useAttention } from '@/features/guidance/use-attention';
import { MembershipAlerts } from '@/features/memberships/MembershipAlerts';
import { PostRail } from '@/features/memberships/PostRail';
import { SetupChecklist } from '@/features/launch/SetupChecklist';
import { CollectionRail } from '@/features/collections/CollectionRail';
import { useFeatureFlag } from '@/lib/flags';
import { AnnouncementCard } from '@/features/guidance/AnnouncementCard';
import { FeedItemSheet } from '@/features/feed/FeedItemSheet';
import { feedEventProps, FeedRowView } from '@/features/feed/FeedRowView';
import { toFeedRows, type FeedRow } from '@/features/feed/feed-rows';
import { useFeed, useResetFeed } from '@/features/feed/use-feed';
import { useHiddenFeedItems } from '@/features/feed/use-feed-feedback';

function Header() {
  // Looking around signed out: a way in instead of the notifications bell.
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return (
    <View className="flex-row items-center px-5 pb-2 pt-4">
      <View className="flex-1">
        <Text accessibilityRole="header" className="text-3xl font-display text-text">
          Nexa Hub
        </Text>
        <Text className="text-sm text-text-muted">Discover Nigerian creators and sellers</Text>
      </View>
      {signedIn ? (
        <View className="flex-row items-center gap-1">
          <CartButton testID="home-cart" />
          <NotificationBell />
        </View>
      ) : (
        <Button
          label={guestCopy.home.signIn}
          variant="secondary"
          size="sm"
          onPress={() => startAuth('signin')}
          testID="home-guest-sign-in"
        />
      )}
    </View>
  );
}

function OfflineBanner() {
  return (
    <View
      testID="home-offline-banner"
      accessibilityLiveRegion="polite"
      className="mx-5 mb-2 rounded-md bg-surface-muted px-3 py-2">
      <Text className="text-xs text-text-muted">
        You’re offline. Showing what we loaded earlier.
      </Text>
    </View>
  );
}

/** "See all" for the sections that have a full list (decided per known type). */
function seeAllFor(section: HomeSection): (() => void) | undefined {
  switch (section.type) {
    case 'trending':
      return () => router.push({ pathname: '/discover/[list]', params: { list: 'trending' } });
    case 'new_arrivals':
      return () => router.push({ pathname: '/discover/[list]', params: { list: 'new' } });
    case 'categories':
      return () => router.push('/discover');
    case 'events':
      return () => router.push('/events');
    case 'student_marketplace':
      return () => router.push('/student-marketplace');
    default:
      return undefined;
  }
}

const tapped = (section: HomeSection, position: number, id: string) =>
  track('home_section_tapped', { sectionType: section.type, position, id });

function HomeRowView({ row }: { row: HomeRow }) {
  switch (row.kind) {
    case 'heading':
      return (
        <SectionHeader
          title={row.section.title}
          onSeeAll={seeAllFor(row.section)}
          testID={`home-section-${row.section.type}`}
        />
      );
    case 'products':
      return (
        <ProductRail
          products={row.section.items}
          testID={`home-rail-${row.section.id}`}
          onPress={(product, position) => {
            tapped(row.section, position, product.id);
            openProduct(product, 'home');
          }}
        />
      );
    case 'stores':
      return (
        <StoreRail
          stores={row.section.items}
          testID="home-featured-stores"
          onPress={(store, position) => {
            tapped(row.section, position, store.id);
            openStore(store.slug, 'home');
          }}
        />
      );
    case 'collections':
      return (
        <CollectionRail
          collections={row.section.items}
          testID="home-collections"
          onPress={(c, position) => {
            tapped(row.section, position, c.id);
            router.push({ pathname: '/collections/[slug]', params: { slug: c.slug, src: 'home' } });
          }}
        />
      );
    case 'events':
      return (
        <EventRail
          events={row.section.items}
          testID="home-events"
          onPress={(event, position) => tapped(row.section, position, event.id)}
        />
      );
    case 'posts':
      return <PostRail posts={row.section.items} testID={`home-rail-${row.section.id}`} />;
    case 'categories':
      return (
        <CategoryTiles
          categories={row.section.items}
          testID="home-categories"
          onPress={(category, position) => {
            tapped(row.section, position, category.slug);
            openCategory(category.slug, 'home');
          }}
        />
      );
  }
}

type Row = HomeRow | FeedRow;
const isFeedRow = (row: Row): row is FeedRow => row.kind.startsWith('feed-');

/**
 * Home (Part 1, adaptive). Buyers: search, the library shortcut when they own something (F5),
 * then the server's sections. Sellers: today's earnings, quick actions and requests first,
 * then the same sections under "Shop", because sellers buy too. R10 (`forYouFeed`): the For You
 * feed follows the sections, in the server's order, page by page; flag off = the F10 Home.
 */
export function HomeScreen() {
  const online = useOnline();
  const attention = useAttention();
  // No tip on top of a payment problem either: tips come last (audit, section 6).
  useFocusEffect(
    useCallback(() => {
      blockGuidance('home-attention', attention === 'payment');
      return () => blockGuidance('home-attention', false);
    }, [attention]),
  );
  const seller = useAuthStore((s) => isSeller(s.user));
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const { data, error, isPending, isError, refetch, isRefetching } = useDiscoverHome();
  const entrance = useEntrance(data !== undefined);
  const [pulling, setPulling] = useState(false);

  const feed = useFeed();
  const collectionsOn = useFeatureFlag('featuredCollections');
  const eventsOn = useFeatureFlag('events');
  const resetFeed = useResetFeed();
  const hidden = useHiddenFeedItems((s) => s.hidden);
  const [sheetItem, setSheetItem] = useState<FeedItem | null>(null);

  const rows = useMemo<Row[]>(() => {
    const home: Row[] = data
      ? toHomeRows(data, { collections: collectionsOn, events: eventsOn })
      : [];
    if (!feed.enabled || (!feed.items.length && !feed.note)) return home;
    return [
      ...home,
      ...toFeedRows({
        items: feed.items,
        hidden,
        personalised: feed.personalised,
        note: feed.note,
        loadingMore: feed.query.isFetchingNextPage,
        moreError: feed.query.isFetchNextPageError,
        caughtUp: feed.caughtUp,
      }),
    ];
  }, [data, feed, hidden, collectionsOn, eventsOn]);

  // One impression per card per visit: ids, kinds and positions only (no personal data).
  const seen = useRef(new Set<string>());
  const onViewable = useCallback(({ viewableItems }: { viewableItems: { item: Row }[] }) => {
    for (const v of viewableItems) {
      const row = v.item;
      if (row.kind !== 'feed-item' || seen.current.has(row.item.id)) continue;
      seen.current.add(row.item.id);
      track('feed_impression', feedEventProps(row.item, row.position));
    }
  }, []);

  const onRefresh = useCallback(async () => {
    setPulling(true);
    seen.current.clear();
    await Promise.all([refetch(), feed.enabled ? resetFeed() : null]);
    setPulling(false);
  }, [refetch, feed.enabled, resetFeed]);

  // A background refresh failed but we still have data: keep showing it and say so.
  const refreshFailed = isError && !!data && online;
  useEffect(() => {
    if (refreshFailed) toast.show(error?.message ?? 'Couldn’t refresh', 'error');
  }, [refreshFailed, error]);

  const listHeader = (
    <View className="gap-3 pb-1">
      <SearchBarButton testID="home-search" />
      {!online && data ? <OfflineBanner /> : null}
      <DeletionBanner />
      {signedIn ? <MembershipAlerts testID="home-membership-alerts" /> : null}
      {/* One thing at a time (audit, section 6): a payment problem, then the checklist. */}
      {signedIn && attention !== 'payment' ? <SetupChecklist testID="home-checklist" /> : null}
      {signedIn && !attention ? <WelcomeCard /> : null}
      <AnnouncementCard screen="home" className="px-5" hold={attention !== null} />
      {seller ? <SellerStrip /> : null}
      <LibraryShortcut />
      {seller && rows.length ? (
        <Text accessibilityRole="header" className="px-5 pt-2 text-xl font-display text-text">
          Shop
        </Text>
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (isPending) {
    body = (
      <>
        {listHeader}
        <HomeSkeleton />
      </>
    );
  } else if (!data) {
    body = (
      <>
        {listHeader}
        {online ? (
          <ErrorState
            testID="home-error"
            message={error?.message}
            onRetry={() => void refetch()}
            retrying={isRefetching}
          />
        ) : (
          <ErrorState
            testID="home-offline"
            variant="offline"
            onRetry={() => void refetch()}
            retrying={isRefetching}
          />
        )}
      </>
    );
  } else {
    body = (
      <FlashList<Row>
        maintainVisibleContentPosition={NEWEST_FIRST}
        testID="home-list"
        data={rows}
        keyExtractor={(row) => row.key}
        getItemType={(row) => row.kind}
        onViewableItemsChanged={feed.enabled ? onViewable : undefined}
        viewabilityConfig={{ itemVisiblePercentThreshold: 50, minimumViewTime: 500 }}
        // Next page before the end (about one screen early), only while there is one.
        onEndReachedThreshold={1}
        onEndReached={() => {
          const q = feed.query;
          if (feed.enabled && q.hasNextPage && !q.isFetchingNextPage && !q.isFetchNextPageError)
            void q.fetchNextPage();
        }}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          isHomeEmpty(data) ? (
            <EmptyState
              testID="home-empty"
              icon="sparkles-outline"
              title="Nothing here yet"
              description="New stores and products will show up here as sellers join."
              actionLabel="Refresh"
              onAction={() => void refetch()}
            />
          ) : null
        }
        contentContainerStyle={{ paddingBottom: spacing[6] }}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} />}
        renderItem={({ item, index }) =>
          isFeedRow(item) ? (
            <Appear index={entrance(index)}>
              <FeedRowView
                row={item}
                onMore={setSheetItem}
                onRetryMore={() => void feed.query.fetchNextPage()}
              />
            </Appear>
          ) : (
            <Appear index={entrance(index)}>
              <HomeRowView row={item} />
            </Appear>
          )
        }
      />
    );
  }

  return (
    <Screen padded={false} testID="home-screen">
      <Header />
      <View className="flex-1">{body}</View>
      {feed.enabled ? <FeedItemSheet item={sheetItem} onClose={() => setSheetItem(null)} /> : null}
    </Screen>
  );
}
