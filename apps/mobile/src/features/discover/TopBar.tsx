import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

/** Back button and title for pushed discovery screens (they have no native header). */
export function TopBar({
  title,
  right,
  testID = 'top-bar',
}: {
  title?: string;
  right?: ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="h-12 flex-row items-center gap-3 px-5" testID={testID}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={12}
        testID={`${testID}-back`}>
        <Ionicons name="arrow-back" size={24} color={colors.text} />
      </Pressable>
      {title ? (
        <Text
          accessibilityRole="header"
          className="flex-1 text-lg font-display text-text"
          numberOfLines={1}>
          {title}
        </Text>
      ) : (
        <View className="flex-1" />
      )}
      {right}
    </View>
  );
}
