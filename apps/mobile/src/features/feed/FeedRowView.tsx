import type { FeedItem } from '@nexa/api-contract';
import { router } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { Button, Text } from '@/components';
import { openProduct, openStore } from '@/features/discover/navigation';
import { ProductRail } from '@/features/discover/ProductRail';
import { useTrending } from '@/features/discover/use-discover-lists';
import { InfoButton } from '@/features/guidance/InfoButton';
import { track, type FeedEventProps } from '@/lib/analytics';
import { useTheme } from '@/theme/ThemeProvider';

import { feedCopy as copy } from './copy';
import { FeedCard } from './FeedCard';
import type { FeedRow } from './feed-rows';

export function feedEventProps(item: FeedItem, position: number): FeedEventProps {
  return {
    itemId: item.id,
    kind: item.kind,
    position,
    reason: item.reason.code,
    productId: item.product?.id ?? null,
    storeId: item.store?.id ?? null,
    featured: !!item.featured,
  };
}

export function openFeedItem(item: FeedItem, position: number) {
  track('feed_click', feedEventProps(item, position));
  if (item.product) openProduct(item.product, 'feed');
  else if (item.store) openStore(item.store.slug, 'feed');
  else if (item.collection)
    router.push({
      pathname: '/collections/[slug]',
      params: { slug: item.collection.slug, src: 'feed' },
    });
}

/** The server's trending list (F10), in its order. */
function TrendingRail({ testID }: { testID: string }) {
  const trending = useTrending();
  const products = trending.data?.pages[0]?.data ?? [];
  if (!products.length) return null;
  return (
    <ProductRail
      products={products.slice(0, 10)}
      testID={testID}
      onPress={(p) => openProduct(p, 'feed')}
    />
  );
}

function CaughtUp() {
  return (
    <View className="gap-2 py-4" testID="feed-caught-up">
      <View className="gap-1 px-5">
        <Text variant="subheading" accessibilityRole="header">
          {copy.caughtUp}
        </Text>
        <Text variant="bodySm" className="text-text-muted">
          {copy.caughtUpBody}
        </Text>
      </View>
      <TrendingRail testID="feed-caught-up-trending" />
    </View>
  );
}

/** One row of the For You part of Home. */
export function FeedRowView({
  row,
  onMore,
  onRetryMore,
}: {
  row: FeedRow;
  onMore: (item: FeedItem) => void;
  onRetryMore: () => void;
}) {
  const { colors } = useTheme();
  switch (row.kind) {
    case 'feed-heading':
      return (
        <View className="flex-row items-center px-5 pt-4" testID="feed-heading">
          <Text variant="heading" accessibilityRole="header" className="flex-1">
            {row.personalised ? copy.heading : copy.headingNotPersonal}
          </Text>
          <InfoButton explainer="feed" testID="feed-info" />
        </View>
      );
    case 'feed-note':
      return (
        <View
          className="mx-5 my-1 rounded-md bg-surface-muted px-3 py-2"
          accessibilityLiveRegion="polite"
          testID="feed-note">
          <Text variant="caption" className="text-text-muted">
            {row.text}
          </Text>
        </View>
      );
    case 'feed-item':
      return (
        <FeedCard
          item={row.item}
          onOpen={() => openFeedItem(row.item, row.position)}
          onMore={() => onMore(row.item)}
          testID={`feed-item-${row.item.id}`}
        />
      );
    case 'feed-more':
      return row.state === 'loading' ? (
        <View className="items-center py-4" testID="feed-loading-more">
          <ActivityIndicator color={colors.textMuted} accessibilityLabel={copy.loadingMore} />
        </View>
      ) : (
        <View className="items-center px-5 py-4">
          <Button
            label={copy.retryMore}
            variant="secondary"
            onPress={onRetryMore}
            testID="feed-retry-more"
          />
        </View>
      );
    case 'feed-trending':
      return (
        <View className="py-4">
          <TrendingRail testID="feed-unavailable-trending" />
        </View>
      );
    case 'feed-caught-up':
      return <CaughtUp />;
  }
}
