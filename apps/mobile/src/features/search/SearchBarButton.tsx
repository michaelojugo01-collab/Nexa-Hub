import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { openSearch } from '@/features/discover/navigation';

import type { SearchFilters } from './search-params';

/** Looks like a search box; tapping it opens the search screen (Home and Discover). */
export function SearchBarButton({
  testID = 'search-bar',
  label = 'Search products and stores',
  filters,
}: {
  testID?: string;
  label?: string;
  /** Start with these filters on (the Student marketplace passes its campus). */
  filters?: Partial<SearchFilters>;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => openSearch(filters)}
      accessibilityRole="search"
      accessibilityLabel={label}
      testID={testID}
      className="mx-5 h-12 flex-row items-center gap-2 rounded-full border border-border bg-surface-muted px-5 active:opacity-80">
      <Ionicons name="search" size={20} color={colors.textMuted} />
      <Text className="text-base text-text-muted">{label}</Text>
    </Pressable>
  );
}
