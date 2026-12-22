import { spacing } from '@nexa/ui';
import type { StoreSummary } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { View } from 'react-native';

import { useFeatureFlag } from '@/lib/flags';
import { StoreBadges } from '@/features/reviews/StoreBadges';
import { Avatar, Badge, Card, LevelBadge, Text } from '@/components';

type Props = {
  stores: StoreSummary[];
  onPress: (store: StoreSummary, position: number) => void;
  testID: string;
};

/** A horizontal row of store cards (Home's "Stores to explore"). */
export function StoreRail({ stores, onPress, testID }: Props) {
  const levels = useFeatureFlag('earnerLevels');
  const level = (s: StoreSummary) => (levels ? s.earnerLevel : null);
  return (
    <FlashList
      horizontal
      data={stores}
      keyExtractor={(s) => s.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: spacing[4] }}
      testID={testID}
      renderItem={({ item, index }) => (
        <View className="px-1 pb-2">
          <Card
            className="w-40"
            testID={`store-card-${item.slug}`}
            onPress={() => onPress(item, index)}
            accessibilityLabel={`${item.name}${item.location ? `, ${item.location}` : ''}${item.badges ? item.badges.map((b) => `, ${b.label}`).join('') : item.verified ? ', verified' : ''}${level(item) ? `, ${level(item)!.name} Earner` : ''}`}>
            <View className="items-start gap-2">
              <Avatar name={item.name} uri={item.avatarUrl} size="md" ring={item.verified} />
              <Text className="text-sm font-display text-text" numberOfLines={1}>
                {item.name}
              </Text>
              {item.location ? (
                <Text className="text-xs text-text-muted" numberOfLines={1}>
                  {item.location}
                </Text>
              ) : null}
              {item.badges?.length || item.verified || level(item) ? (
                <View className="flex-row flex-wrap gap-1">
                  {item.badges ? (
                    <StoreBadges
                      badges={level(item) ? item.badges.slice(0, 1) : item.badges}
                      interactive={false}
                    />
                  ) : item.verified ? (
                    <Badge label="Verified" variant="chrome" />
                  ) : null}
                  {level(item) ? (
                    <LevelBadge level={level(item)!} testID={`store-card-${item.slug}-level`} />
                  ) : null}
                </View>
              ) : null}
            </View>
          </Card>
        </View>
      )}
    />
  );
}
