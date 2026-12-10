import { Ionicons } from '@expo/vector-icons';
import { Pressable } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  testID: string;
};

/** An unticked-by-default tick-box for accepting a document (never pre-ticked). */
export function TickBox({ checked, onChange, label, disabled, testID }: Props) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={label}
      hitSlop={8}
      className="flex-row items-start gap-2 py-1"
      testID={testID}>
      <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={colors.text} />
      <Text className="flex-1 text-sm text-text">{label}</Text>
    </Pressable>
  );
}
