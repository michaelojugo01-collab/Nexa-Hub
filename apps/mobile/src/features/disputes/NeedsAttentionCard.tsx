import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Card } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { useNeedsAttention } from './use-disputes';

/** Store dashboard: refund requests (always), and "Needs your attention" when the server counts any. */
export function NeedsAttentionCard() {
  const { colors } = useTheme();
  const count = useNeedsAttention(true).data ?? 0;
  const open = () => router.push('/seller/requests');
  if (count > 0) {
    return (
      <Card
        onPress={open}
        className="border border-warning bg-warning-bg"
        accessibilityLabel={copy.seller.attentionTitle}
        testID="dashboard-attention">
        <View className="flex-row items-center gap-3">
          <Ionicons name="alert-circle" size={22} color={colors.warning} />
          <View className="flex-1">
            <Text className="text-base font-semibold text-text">{copy.seller.attentionTitle}</Text>
            <Text className="text-sm text-text" testID="dashboard-attention-count">
              {copy.seller.attentionBody(count)}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
      </Card>
    );
  }
  return (
    <Card
      onPress={open}
      accessibilityLabel={copy.seller.dashboardTitle}
      testID="dashboard-requests">
      <View className="flex-row items-center justify-between">
        <View>
          <Text className="text-base font-semibold text-text">{copy.seller.dashboardTitle}</Text>
          <Text className="text-sm text-text-muted">{copy.seller.dashboardBody}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
    </Card>
  );
}
