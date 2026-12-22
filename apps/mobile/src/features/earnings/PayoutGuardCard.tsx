import Ionicons from '@expo/vector-icons/Ionicons';
import type { PayoutGuard } from '@nexa/api-contract';
import { View } from 'react-native';

import { Card, Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * R7 (decision R7-1): why an under-18 seller's payouts wait and what they need. Every word is
 * the server's; there is no action yet (the adult-details flow waits for the lawyer, F13o).
 */
export function PayoutGuardCard({ guard, testID }: { guard: PayoutGuard; testID: string }) {
  const { colors } = useTheme();
  return (
    <Card className="gap-3 bg-surface-muted" testID={testID}>
      <View className="flex-row items-start gap-3">
        <Ionicons name="people-outline" size={22} color={colors.text} accessible={false} />
        <View className="flex-1 gap-1">
          <Text accessibilityRole="header" className="font-display text-subheading text-text">
            {guard.title}
          </Text>
          <Text className="text-body-sm text-text">{guard.message}</Text>
        </View>
      </View>
      <View className="gap-2">
        {guard.steps.map((step, i) => (
          <View key={step} className="flex-row items-start gap-3">
            <Text className="w-5 text-body-sm text-text-muted">{i + 1}.</Text>
            <Text className="flex-1 text-body-sm text-text">{step}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}
