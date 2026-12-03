import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { isSeller } from '@/features/profile/is-seller';
import { useAuthStore } from '@/stores/auth-store';
import { useTheme } from '@/theme/ThemeProvider';

import { Amount } from './Amount';
import { copy } from './copy';
import { shortDate } from './earnings-ui';
import { useEarningsSummary } from './use-earnings';

/** Home for sellers (Part 1): today's sales and the next payout, all from the server. */
export function SellerTodayCard() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const seller = !!user && isSeller(user);
  const summary = useEarningsSummary(seller);
  if (!seller || !summary.data) return null;
  const s = summary.data;
  return (
    <Pressable
      onPress={() => router.push('/seller/earnings')}
      accessibilityRole="button"
      accessibilityLabel={copy.home.open}
      testID="home-seller-today"
      className="mx-5 mb-2 flex-row items-center gap-3 rounded-lg border border-border bg-surface px-5 py-3">
      <Ionicons name="trending-up-outline" size={22} color={colors.text} />
      <View className="flex-1">
        <Text className="text-xs text-text-muted">
          {copy.home.title} · {copy.home.sales(s.today.salesCount)}
        </Text>
        <Amount value={s.today.net} size="lg" testID="home-seller-today-net" />
        {s.nextPayout ? (
          <Text className="text-xs text-text-muted">
            {copy.home.nextPayout(shortDate(s.nextPayout.date))}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}
