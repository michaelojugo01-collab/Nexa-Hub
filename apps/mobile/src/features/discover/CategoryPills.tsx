import { spacing } from '@nexa/ui';
import type { Category } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { cn } from '@/lib/cn';

type Props = {
  categories: Category[];
  onPress: (category: Category, position: number) => void;
  /** Highlights one (a category already chosen). */
  selected?: string | null;
  testID: string;
};

/** Categories as horizontally scrolling pills (Discover, search). */
export function CategoryPills({ categories, onPress, selected, testID }: Props) {
  return (
    <FlashList
      horizontal
      data={categories}
      keyExtractor={(c) => c.slug}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: spacing[4] }}
      testID={testID}
      renderItem={({ item, index }) => (
        <View className="px-1">
          <Pressable
            onPress={() => onPress(item, index)}
            accessibilityRole="button"
            accessibilityLabel={item.name}
            accessibilityState={{ selected: selected === item.slug }}
            hitSlop={4}
            testID={`${testID}-${item.slug}`}
            className={cn(
              'h-10 justify-center rounded-full border px-5 active:opacity-80',
              selected === item.slug ? 'border-primary bg-primary' : 'border-border bg-surface',
            )}>
            <Text
              className={cn('text-sm', selected === item.slug ? 'text-text-inverse' : 'text-text')}>
              {item.name}
            </Text>
          </Pressable>
        </View>
      )}
    />
  );
}

/** Categories as a two-column grid of tiles (Home's "Browse categories"; bounded list). */
export function CategoryTiles({ categories, onPress, testID }: Omit<Props, 'selected'>) {
  const rows: Category[][] = [];
  for (let i = 0; i < categories.length; i += 2) rows.push(categories.slice(i, i + 2));
  return (
    <View className="gap-2 px-5" testID={testID}>
      {rows.map((row, r) => (
        <View key={row[0]!.slug} className="flex-row gap-2">
          {row.map((c, i) => (
            <Pressable
              key={c.slug}
              onPress={() => onPress(c, r * 2 + i)}
              accessibilityRole="button"
              accessibilityLabel={c.name}
              testID={`${testID}-${c.slug}`}
              className="h-12 flex-1 justify-center rounded-md border border-border bg-surface px-3 active:opacity-80">
              <Text className="text-sm text-text" numberOfLines={1}>
                {c.name}
              </Text>
            </Pressable>
          ))}
          {row.length === 1 ? <View className="flex-1" /> : null}
        </View>
      ))}
    </View>
  );
}
