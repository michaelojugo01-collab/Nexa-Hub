import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { Text } from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';
import { useTheme } from '@/theme/ThemeProvider';

import { campusCopy } from './copy';

/** Meeting-on-campus tips (R7): the server's words, on checkout and the buyer's order. */
export function SafetyTips({ tips, testID }: { tips: string[]; testID: string }) {
  const { colors } = useTheme();
  if (tips.length === 0) return null;
  return (
    <View className="gap-2 rounded-lg bg-surface p-4" testID={testID}>
      <View className="flex-row items-center justify-between gap-3">
        <Text
          accessibilityRole="header"
          className="flex-1 font-display text-label uppercase text-text">
          {campusCopy.checkout.safety}
        </Text>
        <InfoButton explainer="campus_safety" className="-my-3 -mr-3" testID={`${testID}-info`} />
      </View>
      {tips.map((tip) => (
        <View key={tip} className="flex-row items-start gap-3">
          <Ionicons
            name="shield-checkmark-outline"
            size={18}
            color={colors.text}
            accessible={false}
          />
          <Text className="flex-1 text-body-sm text-text">{tip}</Text>
        </View>
      ))}
    </View>
  );
}
