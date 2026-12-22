import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { useNeedsAttention } from '@/features/disputes/use-disputes';
import { HomeHeadlines } from '@/features/analytics/HomeHeadlines';
import { EarnerSummary } from '@/features/earner/EarnerSummary';
import { SellerTodayCard } from '@/features/earnings/SellerTodayCard';
import { ShareStoreSheet } from '@/features/stores/ShareStoreSheet';
import { useMyStore } from '@/features/stores/use-my-store';
import { useTheme } from '@/theme/ThemeProvider';

function Action({
  icon,
  label,
  onPress,
  badge,
  testID,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  badge?: number;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} need your attention` : label}
      testID={testID}
      className="h-20 flex-1 items-center justify-center gap-1 rounded-lg border border-border bg-surface active:opacity-80">
      <View>
        <Ionicons name={icon} size={22} color={colors.text} />
        {badge ? (
          <View
            className="absolute -right-3 -top-2 min-w-4 items-center rounded-full bg-primary px-1"
            testID={`${testID}-badge`}>
            <Text className="text-xs font-display text-text-inverse">
              {badge > 99 ? '99+' : badge}
            </Text>
          </View>
        ) : null}
      </View>
      <Text className="text-xs font-display text-text" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Seller Home (Part 1): today's earnings (F7), then Quick add product (F4), Share store (F2)
 * and open refund requests (F8), all from the server. Sellers see the buyer sections below.
 */
export function SellerStrip() {
  const store = useMyStore().data ?? null;
  const attention = useNeedsAttention(true).data ?? 0;
  const [sharing, setSharing] = useState(false);
  return (
    <View testID="home-seller-strip" className="gap-2 pb-2">
      <SellerTodayCard />
      <EarnerSummary className="mx-5" testID="home-earner" />
      <HomeHeadlines />
      <View className="flex-row gap-2 px-5">
        <Action
          icon="add-circle-outline"
          label="Quick add"
          onPress={() => router.push(store ? '/seller/products/new' : '/seller/setup')}
          testID="home-quick-add"
        />
        <Action
          icon="share-social-outline"
          label="Share store"
          onPress={() => (store ? setSharing(true) : router.push('/seller/setup'))}
          testID="home-share-store"
        />
        <Action
          icon="receipt-outline"
          label="Requests"
          badge={attention}
          onPress={() => router.push('/seller/requests')}
          testID="home-requests"
        />
      </View>
      {store ? (
        <ShareStoreSheet visible={sharing} onClose={() => setSharing(false)} store={store} />
      ) : null}
    </View>
  );
}
