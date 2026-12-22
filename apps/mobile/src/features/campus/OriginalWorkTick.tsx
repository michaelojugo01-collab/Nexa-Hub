import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';
import { useTheme } from '@/theme/ThemeProvider';

import { campusCopy } from './copy';

/** The original-work rule for student sellers. The words are the server's. */
export function OriginalWorkTick({
  rule,
  checked,
  onChange,
}: {
  rule: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-start rounded-lg border border-border">
      <Pressable
        onPress={() => onChange(!checked)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={`${campusCopy.originalWork.title}. ${rule}`}
        testID="original-work"
        className="flex-1 flex-row items-start gap-3 py-3 pl-3">
        <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={colors.text} />
        <View className="flex-1 gap-1">
          <Text className="font-display text-label text-text">{campusCopy.originalWork.title}</Text>
          <Text className="text-body-sm text-text">{rule}</Text>
        </View>
      </Pressable>
      <InfoButton explainer="original_work" testID="original-work-info" />
    </View>
  );
}
