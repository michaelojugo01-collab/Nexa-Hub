import type { StoreResult } from '@nexa/api-contract';
import { Pressable, View } from 'react-native';

import { useFeatureFlag } from '@/lib/flags';
import { StoreBadges } from '@/features/reviews/StoreBadges';
import { Avatar, Badge, FollowButton, LevelBadge, Text } from '@/components';

type Props = {
  store: StoreResult;
  onPress: () => void;
  onFollow: () => void;
  following?: boolean;
  testID: string;
};

const count = (n: number, one: string) =>
  `${n.toLocaleString('en-NG')} ${n === 1 ? one : `${one}s`}`;

/** A store in search results: avatar, name, category and Follow (fixed height for the list). */
export function StoreResultRow({ store, onPress, onFollow, following, testID }: Props) {
  const levels = useFeatureFlag('earnerLevels');
  const level = levels ? store.earnerLevel : null;
  const isFollowing = following ?? store.isFollowing;
  return (
    <View className="h-20 flex-row items-center gap-3 px-5" testID={testID}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${store.name}${store.category ? `, ${store.category.name}` : ''}${store.badges ? store.badges.map((b) => `, ${b.label}`).join('') : store.verified ? ', verified' : ''}${level ? `, ${level.name} Earner` : ''}${store.studentBadge ? `, verified ${store.studentBadge.label}` : ''}`}
        className="flex-1 flex-row items-center gap-3 active:opacity-80"
        testID={`${testID}-open`}>
        <Avatar
          name={store.name}
          uri={store.avatar?.small ?? store.avatarUrl}
          size="md"
          ring={store.verified}
        />
        <View className="flex-1 gap-0.5">
          <View className="flex-row items-center gap-2">
            <Text className="shrink text-base font-display text-text" numberOfLines={1}>
              {store.name}
            </Text>
            {store.badges ? (
              <StoreBadges
                badges={level ? store.badges.slice(0, 1) : store.badges}
                interactive={false}
              />
            ) : store.verified ? (
              <Badge label="Verified" variant="chrome" />
            ) : null}
            {level ? <LevelBadge level={level} testID={`${testID}-level`} /> : null}
          </View>
          <Text className="text-xs text-text-muted" numberOfLines={1}>
            {[store.studentBadge?.label, store.category?.name, count(store.productCount, 'product')]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Text className="text-xs text-text-subtle" numberOfLines={1}>
            {count(store.followerCount, 'follower')}
          </Text>
        </View>
      </Pressable>
      <FollowButton
        following={isFollowing}
        name={store.name}
        onPress={onFollow}
        testID={`${testID}-follow`}
      />
    </View>
  );
}
