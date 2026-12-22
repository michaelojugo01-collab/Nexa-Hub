import { isApiError, type ProductSummary } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { Platform, Share, View } from 'react-native';
import { Image } from 'expo-image';

import { Badge, EmptyState, ErrorState, IconButton, Screen, Skeleton, Text } from '@/components';
import { openProduct } from '@/features/discover/navigation';
import { ProductGrid } from '@/features/discover/ProductGrid';
import { TopBar } from '@/features/discover/TopBar';
import { track } from '@/lib/analytics';
import { logger } from '@/lib/logger';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';

import { collectionCopy as copy } from './copy';
import { useCollection } from './use-collections';

/**
 * A featured collection (R10): the server's title, cover, curator's note, dates and items in
 * the server's order (only live, public items; the server removes the rest). Ended or missing
 * collections show the server's message. Sharing sends the public web link (F3).
 */
export function CollectionScreen() {
  const online = useOnline();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const collection = useCollection(String(slug ?? ''));
  const c = collection.data;

  const share = async () => {
    if (!c) return;
    track('share_tapped', { productId: null, storeId: null });
    try {
      await Share.share(
        Platform.select({
          ios: { message: c.title, url: c.shareUrl },
          default: { message: copy.shareMessage(c.title, c.shareUrl) },
        }),
        { dialogTitle: copy.share },
      );
    } catch (error) {
      logger.warn('Share failed', error);
      toast.show('Couldn’t open sharing.', 'error');
    }
  };

  let body: React.ReactNode;
  if (collection.isPending) {
    body = (
      <View className="gap-3 px-5" testID="collection-loading">
        <Skeleton className="aspect-4/3 w-full rounded-lg" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-full" />
      </View>
    );
  } else if (!c) {
    const code = isApiError(collection.error) ? collection.error.code : null;
    body =
      code === 'COLLECTION_EXPIRED' || code === 'COLLECTION_NOT_FOUND' || code === 'FEATURE_OFF' ? (
        <EmptyState
          icon="albums-outline"
          title={code === 'COLLECTION_EXPIRED' ? copy.endedTitle : copy.notFoundTitle}
          description={collection.error?.message}
          actionLabel={copy.backToDiscover}
          onAction={() => router.replace('/discover')}
          testID={code === 'COLLECTION_EXPIRED' ? 'collection-ended' : 'collection-not-found'}
        />
      ) : (
        <ErrorState
          testID={online ? 'collection-error' : 'collection-offline'}
          variant={online ? 'error' : 'offline'}
          message={online ? collection.error?.message : undefined}
          onRetry={() => void collection.refetch()}
          retrying={collection.isRefetching}
        />
      );
  } else {
    const header = (
      <View className="gap-3 px-5 pb-4" testID="collection-header">
        {c.coverUrl ? (
          <Image
            source={{ uri: c.coverUrl }}
            contentFit="cover"
            transition={200}
            accessible={false}
            className="aspect-4/3 w-full rounded-lg bg-surface-muted"
          />
        ) : null}
        <View className="flex-row flex-wrap items-center gap-2">
          <Badge label={c.scheduleLabel} variant="neutral" icon="calendar-outline" />
          <Badge label={copy.items(c.itemCount)} variant="neutral" icon={null} />
        </View>
        <Text variant="title" accessibilityRole="header">
          {c.title}
        </Text>
        <Text variant="body" className="text-text">
          {c.description}
        </Text>
        {c.curatorNote ? (
          <View className="gap-1 rounded-md bg-surface-muted p-3" testID="collection-note">
            <Text variant="overline" className="text-text-muted">
              {copy.curatedBy(c.curator)}
            </Text>
            <Text variant="bodySm" className="text-text">
              {c.curatorNote}
            </Text>
          </View>
        ) : null}
      </View>
    );
    body = (
      <ProductGrid
        products={c.items}
        header={header}
        empty={<EmptyState icon="albums-outline" title={copy.empty} testID="collection-empty" />}
        refreshing={collection.isRefetching}
        onRefresh={() => void collection.refetch()}
        onPress={(p: ProductSummary) => openProduct(p, 'collection')}
        testID="collection-items"
      />
    );
  }

  return (
    <Screen padded={false} testID="collection-screen">
      <TopBar
        title={c?.title ?? ''}
        testID="collection-top-bar"
        right={
          c ? (
            <IconButton
              icon="share-outline"
              accessibilityLabel={copy.share}
              onPress={() => void share()}
              testID="collection-share"
            />
          ) : null
        }
      />
      <View className="flex-1">{body}</View>
    </Screen>
  );
}
