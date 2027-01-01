import Ionicons from '@expo/vector-icons/Ionicons';
import type { ProductSummary } from '@nexa/api-contract';
import type { UseInfiniteQueryResult, InfiniteData } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Card, ErrorState, RefreshControl, Skeleton, Text } from '@/components';
import { useCategories } from '@/features/onboarding/use-categories';
import { copy as campaignCopy } from '@/features/campaigns/copy';
import { copy as eventCopy } from '@/features/events/copy';
import { EventRail } from '@/features/events/event-ui';
import { useEventSections } from '@/features/events/use-events';
import { copy as leaderboardCopy } from '@/features/leaderboards/copy';
import { SearchBarButton } from '@/features/search/SearchBarButton';
import { track } from '@/lib/analytics';
import { useAnyFlag, useFeatureFlag } from '@/lib/flags';
import { CollectionRail } from '@/features/collections/CollectionRail';
import { collectionCopy } from '@/features/collections/copy';
import { useCollections } from '@/features/collections/use-collections';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';
import { AnnouncementCard } from '@/features/guidance/AnnouncementCard';

import { CategoryPills } from './CategoryPills';
import { openCategory, openProduct } from './navigation';
import { ProductRail } from './ProductRail';
import { SectionHeader } from './SectionHeader';
import { useNewArrivals, useTrending } from './use-discover-lists';

type Page = { data: ProductSummary[]; nextCursor: string | null };

function RailSkeleton({ testID }: { testID: string }) {
  return (
    <View className="flex-row gap-3 px-5" testID={testID} accessibilityLabel="Loading">
      {[0, 1, 2].map((i) => (
        <View key={i} className="w-40 gap-2">
          <Skeleton className="aspect-square w-full rounded-lg" />
          <Skeleton className="h-4 w-3/4" />
        </View>
      ))}
    </View>
  );
}

/** A Discover section from a paginated list: its first page as a rail, with See all. */
function ListSection({
  title,
  list,
  query,
  online,
}: {
  title: string;
  list: 'trending' | 'new';
  query: UseInfiniteQueryResult<InfiniteData<Page>, Error>;
  online: boolean;
}) {
  const items = query.data?.pages[0]?.data.slice(0, 10) ?? [];
  let body: React.ReactNode;
  if (query.isPending) body = <RailSkeleton testID={`discover-${list}-loading`} />;
  else if (!query.data) {
    body = (
      <ErrorState
        testID={online ? `discover-${list}-error` : `discover-${list}-offline`}
        error={query.error}
        variant={online ? undefined : 'offline'}
        message={online ? query.error?.message : undefined}
        onRetry={() => void query.refetch()}
        retrying={query.isRefetching}
        className="py-4"
      />
    );
  } else if (!items.length) {
    body = (
      <Text className="px-5 text-sm text-text-muted" testID={`discover-${list}-empty`}>
        Nothing here yet. Check back soon.
      </Text>
    );
  } else {
    body = (
      <ProductRail
        products={items}
        testID={`discover-${list}-rail`}
        onPress={(product, position) => {
          track('result_tapped', { kind: `discover:${list}`, position, id: product.id, query: '' });
          openProduct(product, 'discover');
        }}
      />
    );
  }
  return (
    <View testID={`discover-${list}`}>
      <SectionHeader
        title={title}
        testID={`discover-${list}-header`}
        onSeeAll={
          items.length
            ? () => router.push({ pathname: '/discover/[list]', params: { list } })
            : undefined
        }
      />
      {body}
    </View>
  );
}

/** R7 (`studentMarketplace`): the way into the student marketplace. */
function StudentEntry() {
  const { colors } = useTheme();
  if (!useFeatureFlag('studentMarketplace')) return null;
  return (
    <View className="px-5 pt-5">
      <Card
        testID="discover-entry-studentMarketplace"
        onPress={() => router.push('/student-marketplace')}
        accessibilityLabel="Student marketplace. Notes, books, thrift and services from students near you.">
        <View className="flex-row items-center gap-3">
          <Ionicons name="school-outline" size={22} color={colors.text} accessible={false} />
          <View className="flex-1">
            <Text className="text-base font-display text-text">Student marketplace</Text>
            <Text className="text-sm text-text-muted">
              Notes, books, thrift and services from students near you.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} accessible={false} />
        </View>
      </Card>
    </View>
  );
}

/**
 * One row for earning and rankings (O-04): Get paid to post (`campaigns`) and Rankings (a public
 * board on, R10 or R12), side by side when both are on.
 */
function EarnAndRankings() {
  const { colors } = useTheme();
  const campaigns = useFeatureFlag('campaigns');
  const rankings = useAnyFlag(['leaderboards', 'earnerLeaderboards']);
  const both = campaigns && rankings;
  if (!campaigns && !rankings) return null;
  const tile = (
    path: '/campaigns' | '/leaderboards',
    icon: 'megaphone-outline' | 'podium-outline',
    title: string,
    body: string,
    testID: string,
  ) => (
    <Card
      onPress={() => router.push(path)}
      accessibilityLabel={`${title}. ${body}`}
      className="flex-1 justify-center"
      testID={testID}>
      <View className="flex-row items-center gap-3">
        <Ionicons name={icon} size={22} color={colors.text} accessible={false} />
        <View className="flex-1">
          <Text className="text-base font-display text-text">{title}</Text>
          {both ? null : <Text className="text-sm text-text-muted">{body}</Text>}
        </View>
        {both ? null : (
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} accessible={false} />
        )}
      </View>
    </Card>
  );
  return (
    <View className="flex-row gap-3 px-5 pt-5" testID="discover-earn-row">
      {campaigns
        ? tile(
            '/campaigns',
            'megaphone-outline',
            campaignCopy.title,
            campaignCopy.body,
            'discover-campaigns',
          )
        : null}
      {rankings
        ? tile(
            '/leaderboards',
            'podium-outline',
            leaderboardCopy.title,
            leaderboardCopy.discoverBody,
            'discover-rankings',
          )
        : null}
    </View>
  );
}

/** R15 (`events`): what's on, the server's first section, and the way to all of them. */
function EventsSection() {
  const on = useFeatureFlag('events');
  const first = useEventSections(undefined).data?.sections[0];
  if (!on || !first) return null;
  return (
    <View testID="discover-events">
      <SectionHeader
        title={eventCopy.discover.title}
        onSeeAll={() => router.push('/events')}
        testID="discover-events-header"
      />
      <EventRail events={first.items} testID="discover-events-rail" />
    </View>
  );
}

/** R10 (`featuredCollections`): the server's live collections as a rail. */
function CollectionsSection() {
  const on = useFeatureFlag('featuredCollections');
  const collections = useCollections();
  const items = collections.data?.pages[0]?.data ?? [];
  if (!on || !items.length) return null;
  return (
    <View testID="discover-collections">
      <SectionHeader title={collectionCopy.railTitle} />
      <CollectionRail
        collections={items}
        testID="discover-collections-rail"
        onPress={(c) =>
          router.push({
            pathname: '/collections/[slug]',
            params: { slug: c.slug, src: 'discover' },
          })
        }
      />
    </View>
  );
}

/** Discover tab (Part 1): search, category pills, Trending and New with See all. */
export function DiscoverScreen() {
  const online = useOnline();
  const categories = useCategories();
  const trending = useTrending();
  const fresh = useNewArrivals();
  const collections = useCollections();
  const [pulling, setPulling] = useState(false);

  return (
    <View className="flex-1" testID="discover-screen">
      <ScrollView
        contentContainerClassName="pb-8"
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={async () => {
              setPulling(true);
              await Promise.all([
                trending.refetch(),
                fresh.refetch(),
                categories.refetch(),
                collections.refetch(),
              ]);
              setPulling(false);
            }}
          />
        }>
        <Text accessibilityRole="header" className="px-5 pb-3 pt-4 text-2xl font-display text-text">
          Discover
        </Text>
        <SearchBarButton testID="discover-search" />
        <AnnouncementCard screen="discover" className="px-5 pt-3" />
        {!online ? (
          <View
            className="mx-5 mt-3 rounded-md bg-surface-muted px-3 py-2"
            testID="discover-offline-banner">
            <Text className="text-xs text-text-muted">
              You’re offline. Showing what we loaded earlier.
            </Text>
          </View>
        ) : null}
        <View className="pt-4">
          {categories.isPending ? (
            <View className="flex-row gap-2 px-5" testID="discover-categories-loading">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10 w-24 rounded-full" />
              ))}
            </View>
          ) : categories.data?.length ? (
            <CategoryPills
              categories={categories.data}
              testID="discover-categories"
              onPress={(c) => openCategory(c.slug, 'discover')}
            />
          ) : null}
        </View>
        <EarnAndRankings />
        <EventsSection />
        <CollectionsSection />
        <StudentEntry />
        <ListSection title="Trending this week" list="trending" query={trending} online={online} />
        <ListSection title="New arrivals" list="new" query={fresh} online={online} />
      </ScrollView>
    </View>
  );
}
