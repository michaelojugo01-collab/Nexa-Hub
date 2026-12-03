import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { IconButton, Text } from '@/components';

/** Top bar of the reader, players and item screens: back, title and actions. */
export function ItemHeader({
  title,
  subtitle,
  right,
  onReport,
  testID = 'item-header',
}: {
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  onReport?: () => void;
  testID?: string;
}) {
  return (
    <View className="flex-row items-center gap-2 border-b border-border px-5 py-1" testID={testID}>
      <IconButton
        icon="arrow-back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/library'))}
        accessibilityLabel="Back"
        className="-ml-3"
        testID={`${testID}-back`}
      />
      <View className="flex-1">
        <Text
          accessibilityRole="header"
          className="font-display text-subheading uppercase text-text"
          numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-caption text-text-muted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {onReport ? (
        <IconButton
          icon="flag-outline"
          onPress={onReport}
          accessibilityLabel="Report this content"
          className="-mr-3"
          testID={`${testID}-report`}
        />
      ) : null}
    </View>
  );
}
