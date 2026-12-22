import type { Supporter } from '@nexa/api-contract';
import { View } from 'react-native';

import { Avatar, Badge, Text } from '@/components';

import { copy } from './copy';

/** One supporter: the server's rank and name (first name or username). Never an amount. */
export function SupporterRow({ supporter, testID }: { supporter: Supporter; testID: string }) {
  return (
    <View
      className="min-h-12 flex-row items-center gap-3 py-2"
      accessible
      accessibilityLabel={`${copy.supporters.rank(supporter.rank)}, ${supporter.name}${supporter.isYou ? `, ${copy.supporters.you}` : ''}`}
      testID={testID}>
      <Text variant="label" className="w-8 text-center text-text-muted">
        {supporter.rank}
      </Text>
      <Avatar name={supporter.name} uri={supporter.avatarUrl} size="md" />
      <Text className="flex-1 text-body text-text" numberOfLines={1}>
        {supporter.name}
      </Text>
      {supporter.isYou ? (
        <Badge label={copy.supporters.you} variant="neutral" icon="person" />
      ) : null}
    </View>
  );
}
