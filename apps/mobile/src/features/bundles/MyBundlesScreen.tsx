import { AnnouncementCard } from '@/features/guidance/AnnouncementCard';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  PriceText,
  Screen,
  SkeletonListItem,
  Text,
} from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';

import { BundleCover } from './BundleCover';
import { copy } from './copy';
import { useMyBundles } from './use-bundles';

/** /seller/bundles (R1): the seller's bundles (draft, live, unpublished) and New bundle. */
export function MyBundlesScreen() {
  const list = useMyBundles();
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

  let body;
  if (list.isPending) {
    body = (
      <View testID="my-bundles-loading">
        {[0, 1, 2].map((i) => (
          <SkeletonListItem key={i} />
        ))}
      </View>
    );
  } else if (list.isError && !rows.length) {
    body = (
      <ErrorState
        variant={isOfflineError(list.error) ? 'offline' : 'error'}
        message={errorMessage(list.error)}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
        testID="my-bundles-error"
      />
    );
  } else if (!rows.length) {
    body = (
      <EmptyState
        icon="albums-outline"
        title={copy.list.emptyTitle}
        description={copy.list.emptyBody}
        testID="my-bundles-empty"
      />
    );
  } else {
    body = rows.map((b) => (
      <Pressable
        key={b.id}
        onPress={() =>
          router.push({ pathname: '/seller/bundles/[id]', params: { id: b.id } } as never)
        }
        accessibilityRole="button"
        accessibilityLabel={`${b.title || copy.list.untitled}, ${copy.list.state[b.state]}`}
        className="min-h-12 flex-row items-center gap-3 border-b border-border py-3"
        testID={`my-bundle-${b.id}`}>
        <View className="w-16">
          <BundleCover cover={b.cover} className="rounded-md" />
        </View>
        <View className="flex-1 gap-1">
          <Text className="font-display text-label text-text" numberOfLines={2}>
            {b.title || copy.list.untitled}
          </Text>
          <View className="flex-row flex-wrap items-center gap-2">
            <Badge
              label={copy.list.state[b.state]}
              variant={b.state === 'live' ? 'success' : 'neutral'}
              icon={b.state === 'live' ? 'checkmark-circle' : 'ellipse-outline'}
            />
            <Text className="text-caption text-text-muted">{copy.list.items(b.items.length)}</Text>
          </View>
        </View>
        {b.price ? <PriceText amountKobo={b.price.amountKobo} size="sm" /> : null}
      </Pressable>
    ));
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        <Button
          label={copy.list.new}
          onPress={() => router.push('/seller/bundles/new' as never)}
          fullWidth
          testID="my-bundles-new"
        />
      }
      testID="my-bundles">
      <ItemHeader title={copy.list.title} testID="my-bundles-header" />
      <View className="gap-4 px-5 py-2">
        <AnnouncementCard screen="my_bundles" />
        {body}
      </View>
    </Screen>
  );
}
