import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { EmptyState, ErrorState, Screen } from '@/components';
import { track } from '@/lib/analytics';
import { useOnline } from '@/lib/use-online';

import { openProduct } from './navigation';
import { ProductGrid, ProductGridSkeleton } from './ProductGrid';
import { TopBar } from './TopBar';
import { useNewArrivals, useTrending } from './use-discover-lists';
import { usePagedList } from './use-paged-products';

const LISTS = {
  trending: { title: 'Trending this week', empty: 'Nothing is trending yet. Check back soon.' },
  new: { title: 'New arrivals', empty: 'No new products yet.' },
} as const;

type ListName = keyof typeof LISTS;

/** "See all" for Trending (sales in the last 7 days) and New arrivals, in the server's order. */
export function DiscoverListScreen() {
  const { list } = useLocalSearchParams<{ list: string }>();
  if (list !== 'trending' && list !== 'new') {
    return (
      <Screen padded={false} testID="discover-list">
        <TopBar />
        <EmptyState title="We couldn’t find that list" testID="discover-list-unknown" />
      </Screen>
    );
  }
  return <ListBody list={list} />;
}

function ListBody({ list }: { list: ListName }) {
  const online = useOnline();
  const trending = useTrending();
  const fresh = useNewArrivals();
  const query = list === 'trending' ? trending : fresh;
  const paged = usePagedList(query);
  const [pulling, setPulling] = useState(false);
  const copy = LISTS[list];

  let body: React.ReactNode;
  if (query.isPending) body = <ProductGridSkeleton testID="discover-list-loading" />;
  else if (!query.data) {
    body = (
      <ErrorState
        testID={online ? 'discover-list-error' : 'discover-list-offline'}
        error={query.error}
        variant={online ? undefined : 'offline'}
        message={online ? query.error?.message : undefined}
        onRetry={() => void query.refetch()}
        retrying={query.isRefetching}
      />
    );
  } else {
    body = (
      <ProductGrid
        testID="discover-list-grid"
        products={paged.items}
        onPress={(product, position) => {
          track('result_tapped', { kind: `list:${list}`, position, id: product.id, query: '' });
          openProduct(product, 'discover');
        }}
        onEndReached={paged.fetchNextPage}
        hasNextPage={paged.hasNextPage}
        fetchingNextPage={paged.fetchingNextPage}
        nextPageError={paged.nextPageError}
        onRetryNextPage={paged.fetchNextPage}
        refreshing={pulling}
        onRefresh={async () => {
          setPulling(true);
          await query.refetch();
          setPulling(false);
        }}
        empty={
          <EmptyState title={copy.empty} testID="discover-list-empty" icon="sparkles-outline" />
        }
      />
    );
  }
  return (
    <Screen padded={false} testID="discover-list">
      <TopBar title={copy.title} />
      <View className="flex-1">{body}</View>
    </Screen>
  );
}
