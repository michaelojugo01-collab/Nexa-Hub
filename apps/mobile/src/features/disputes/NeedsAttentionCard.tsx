import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Card, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useNeedsAttention } from './use-disputes';

/** Store tab: "Needs your attention", only while the server counts any. */
export function NeedsAttentionCard() {
  const { colors } = useTheme();
  const count = useNeedsAttention(true).data ?? 0;
  const open = () => router.push('/seller/requests');
  if (!count) return null;
  return (
    <Card
      onPress={open}
      className="border border-warning bg-warning-bg"
      accessibilityLabel={copy.seller.attentionTitle}
      testID="dashboard-attention">
      <View className="flex-row items-center gap-3">
        <Ionicons name="alert-circle" size={22} color={colors.warning} />
        <View className="flex-1">
          <Text className="text-base font-display text-text">{copy.seller.attentionTitle}</Text>
          <Text className="text-sm text-text" testID="dashboard-attention-count">
            {copy.seller.attentionBody(count)}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
    </Card>
  );
}
