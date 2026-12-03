import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { useAuthStore } from '@/stores/auth-store';
import { useTheme } from '@/theme/ThemeProvider';

import { progressWords } from './library-ui';
import { useLibrary } from './use-library';

/** Home shortcut for buyers who own something: "Continue" on the latest item. */
export function LibraryShortcut() {
  const { colors } = useTheme();
  const signedIn = useAuthStore((s) => s.status === 'signedIn' && !s.onboarding);
  const library = useLibrary('products', '', signedIn);
  const items = library.data?.pages[0]?.data.filter((i) => i.status === 'active') ?? [];
  if (!signedIn || !items.length) return null;
  const latest = items[0]!;
  const progress = progressWords(latest.progress);
  return (
    <Pressable
      onPress={() => router.push('/library')}
      accessibilityRole="button"
      accessibilityLabel="Open your library"
      testID="home-library"
      className="mx-5 mb-2 flex-row items-center gap-3 rounded-lg bg-surface-muted px-5 py-3">
      <Ionicons name="library-outline" size={22} color={colors.text} />
      <View className="flex-1">
        <Text className="text-sm font-display text-text">Your library</Text>
        <Text className="text-xs text-text-muted" numberOfLines={1}>
          {latest.product.title}
          {progress ? ` · ${progress}` : ''}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}
