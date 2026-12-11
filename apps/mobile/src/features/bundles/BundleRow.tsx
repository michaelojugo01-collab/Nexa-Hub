import type { BundleSummary } from '@nexa/api-contract';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Badge, PriceText, Text } from '@/components';

import { BundleCover } from './BundleCover';
import { copy } from './copy';

/** One bundle in a list (store page, "Also in a bundle"): cover, title, price, server savings. */
export function BundleRow({ bundle, testID }: { bundle: BundleSummary; testID: string }) {
  return (
    <Pressable
      onPress={() => router.push(`/bundle/${bundle.store.slug}/${bundle.slug}` as never)}
      accessibilityRole="button"
      accessibilityLabel={`${bundle.title}, ${copy.list.items(bundle.itemCount)}`}
      className="min-h-12 flex-row items-center gap-3 rounded-lg bg-surface p-3 active:bg-surface-muted"
      testID={testID}>
      <View className="w-16">
        <BundleCover cover={bundle.cover} className="rounded-md" />
      </View>
      <View className="flex-1 gap-1">
        <Text className="font-display text-label text-text" numberOfLines={2}>
          {bundle.title}
        </Text>
        <Text className="text-caption text-text-muted">
          {copy.list.items(bundle.itemCount)} · {bundle.worthLabel}
        </Text>
      </View>
      <View className="items-end gap-1">
        <PriceText amountKobo={bundle.price.amountKobo} size="sm" />
        {bundle.savingsLabel ? (
          <Badge label={bundle.savingsLabel} variant="success" icon="pricetag" />
        ) : null}
      </View>
    </Pressable>
  );
}
