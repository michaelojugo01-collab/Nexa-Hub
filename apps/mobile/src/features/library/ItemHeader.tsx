import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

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
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-3 border-b border-border px-4 py-2" testID={testID}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/library'))}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={12}
        testID={`${testID}-back`}>
        <Ionicons name="arrow-back" size={24} color={colors.text} />
      </Pressable>
      <View className="flex-1">
        <Text className="text-base font-semibold text-text" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-xs text-text-muted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {onReport ? (
        <Pressable
          onPress={onReport}
          accessibilityRole="button"
          accessibilityLabel="Report this content"
          hitSlop={8}
          testID={`${testID}-report`}>
          <Ionicons name="flag-outline" size={22} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}
