import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

import { openSearch } from '@/features/discover/navigation';

/** Looks like a search box; tapping it opens the search screen (Home and Discover). */
export function SearchBarButton({ testID = 'search-bar' }: { testID?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => openSearch()}
      accessibilityRole="search"
      accessibilityLabel="Search products and stores"
      testID={testID}
      className="mx-4 h-12 flex-row items-center gap-2 rounded-full border border-border bg-surface-muted px-4 active:opacity-80">
      <Ionicons name="search" size={20} color={colors.textMuted} />
      <Text className="text-base text-text-muted">Search products and stores</Text>
    </Pressable>
  );
}
