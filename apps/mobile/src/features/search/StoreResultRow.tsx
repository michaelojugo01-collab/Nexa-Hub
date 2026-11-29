import type { StoreResult } from '@nexa/api-contract';
import { Pressable, Text, View } from 'react-native';

import { Avatar, Badge, Button } from '@/components';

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
  const isFollowing = following ?? store.isFollowing;
  return (
    <View className="h-20 flex-row items-center gap-3 px-4" testID={testID}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${store.name}${store.category ? `, ${store.category.name}` : ''}${store.verified ? ', verified' : ''}`}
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
            <Text className="shrink text-base font-semibold text-text" numberOfLines={1}>
              {store.name}
            </Text>
            {store.verified ? <Badge label="Verified" variant="chrome" /> : null}
          </View>
          <Text className="text-xs text-text-muted" numberOfLines={1}>
            {[store.category?.name, count(store.productCount, 'product')]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Text className="text-xs text-text-subtle" numberOfLines={1}>
            {count(store.followerCount, 'follower')}
          </Text>
        </View>
      </Pressable>
      <Button
        label={isFollowing ? 'Following' : 'Follow'}
        variant={isFollowing ? 'secondary' : 'primary'}
        size="sm"
        onPress={onFollow}
        accessibilityLabel={isFollowing ? `Unfollow ${store.name}` : `Follow ${store.name}`}
        testID={`${testID}-follow`}
      />
    </View>
  );
}
