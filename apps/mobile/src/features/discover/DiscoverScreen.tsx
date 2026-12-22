import Ionicons from '@expo/vector-icons/Ionicons';
import type { ProductSummary } from '@nexa/api-contract';
import type { UseInfiniteQueryResult, InfiniteData } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Card, ErrorState, RefreshControl, Skeleton, Text } from '@/components';
import { useCategories } from '@/features/onboarding/use-categories';
import { copy as campaignCopy } from '@/features/campaigns/copy';
import { copy as leaderboardCopy } from '@/features/leaderboards/copy';
import { SearchBarButton } from '@/features/search/SearchBarButton';
import { track } from '@/lib/analytics';
import { useFeatureFlag } from '@/lib/flags';
import { PressableScale } from '@/components/internal/PressableScale';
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
        variant={online ? 'error' : 'offline'}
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

/** R14 (`campaigns`): the way into Get paid to post. */
function CampaignsEntry() {
  const { colors } = useTheme();
  if (!useFeatureFlag('campaigns')) return null;
  return (
    <View className="px-5 pt-5">
      <Card
        onPress={() => router.push('/campaigns')}
        accessibilityLabel={campaignCopy.title}
        testID="discover-campaigns">
        <View className="flex-row items-center gap-3">
          <Ionicons name="megaphone-outline" size={22} color={colors.text} />
          <View className="flex-1">
            <Text className="text-base font-display text-text">{campaignCopy.title}</Text>
            <Text className="text-sm text-text-muted">{campaignCopy.body}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
      </Card>
    </View>
  );
}

/** R12 (`earnerLeaderboards`): the way into the earner leaderboards. */
function EarnerLeaderboardsEntry() {
  const { colors } = useTheme();
  if (!useFeatureFlag('earnerLeaderboards')) return null;
  return (
    <View className="px-5 pt-5">
      <Card
        onPress={() => router.push('/leaderboards')}
        accessibilityLabel={leaderboardCopy.title}
        testID="discover-leaderboards">
        <View className="flex-row items-center gap-3">
          <Ionicons name="podium-outline" size={22} color={colors.text} />
          <View className="flex-1">
            <Text className="text-base font-display text-text">{leaderboardCopy.title}</Text>
            <Text className="text-sm text-text-muted">{leaderboardCopy.discoverBody}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
      </Card>
    </View>
  );
}

/** R10 (`leaderboards`): the way into Top and trending. */
function TopAndTrendingEntry() {
  const { colors } = useTheme();
  if (!useFeatureFlag('leaderboards')) return null;
  return (
    <View className="px-5 pt-5">
      <PressableScale
        onPress={() => router.push('/discover/leaderboards')}
        accessibilityRole="button"
        accessibilityLabel="Top and trending. Top creators and trending products."
        className="flex-row items-center gap-3 rounded-lg border border-border bg-surface p-4"
        testID="discover-entry-leaderboards">
        <Ionicons name="trending-up-outline" size={22} color={colors.text} accessible={false} />
        <View className="flex-1">
          <Text className="text-base font-display text-text">Top and trending</Text>
          <Text className="text-sm text-text-muted">Top creators and trending products.</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textSubtle} accessible={false} />
      </PressableScale>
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
        <CampaignsEntry />
        <EarnerLeaderboardsEntry />
        <TopAndTrendingEntry />
        <CollectionsSection />
        <StudentEntry />
        <ListSection title="Trending this week" list="trending" query={trending} online={online} />
        <ListSection title="New arrivals" list="new" query={fresh} online={online} />
      </ScrollView>
    </View>
  );
}
