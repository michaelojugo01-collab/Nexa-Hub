import type { Post } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { View } from 'react-native';

import { PostCard } from './PostCard';

/** Home's "From creators you support" (R3): the server's posts, in its order. */
export function PostRail({ posts, testID }: { posts: Post[]; testID: string }) {
  return (
    <FlashList
      horizontal
      data={posts}
      keyExtractor={(p) => p.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: spacing[4] }}
      testID={testID}
      renderItem={({ item }) => (
        <View className="px-1 pb-2">
          <PostCard post={item} showStore compact returnTo="/" testID={`home-post-${item.id}`} />
        </View>
      )}
    />
  );
}
