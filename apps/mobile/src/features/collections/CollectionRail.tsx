import type { CollectionSummary } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { View } from 'react-native';

import { Text } from '@/components';
import { PressableScale } from '@/components/internal/PressableScale';

import { collectionCopy as copy } from './copy';

/** A rail of featured collections (Home and Discover), in the server's order. */
export function CollectionRail({
  collections,
  onPress,
  testID,
}: {
  collections: CollectionSummary[];
  onPress: (collection: CollectionSummary, position: number) => void;
  testID: string;
}) {
  return (
    <FlashList
      horizontal
      data={collections}
      keyExtractor={(c) => c.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: spacing[4] }}
      testID={testID}
      renderItem={({ item, index }) => (
        <View className="w-rail px-1">
          <PressableScale
            onPress={() => onPress(item, index)}
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${copy.items(item.itemCount)}`}
            className="overflow-hidden rounded-lg border border-border bg-surface"
            testID={`${testID}-item-${item.slug}`}>
            {item.coverUrl ? (
              <Image
                source={{ uri: item.coverUrl }}
                contentFit="cover"
                transition={200}
                accessible={false}
                className="aspect-4/3 w-full bg-surface-muted"
              />
            ) : (
              <View className="aspect-4/3 w-full bg-surface-muted" />
            )}
            <View className="gap-1 p-3">
              <Text variant="overline" className="text-text-muted">
                {copy.items(item.itemCount)}
              </Text>
              <Text className="min-h-10 font-display text-sm text-text" numberOfLines={2}>
                {item.title}
              </Text>
            </View>
          </PressableScale>
        </View>
      )}
    />
  );
}
