import { Switch, type SwitchProps } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';

type ToggleProps = Omit<
  SwitchProps,
  'trackColor' | 'thumbColor' | 'ios_backgroundColor' | 'onValueChange'
> & {
  onValueChange?: (value: boolean) => void;
  /** Required: switches have no visible text of their own */
  accessibilityLabel: string;
  testID?: string;
};

/**
 * On/off switch. The platform's own switch (its spring and gestures are what people expect),
 * coloured from the theme: "on" is the primary contrast colour, never the system accent
 * (Android would otherwise use teal or green). A selection tick on change.
 */
export function Toggle({ value, onValueChange, disabled, ...rest }: ToggleProps) {
  const { colors } = useTheme();
  return (
    <Switch
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        haptics.selection();
        onValueChange?.(next);
      }}
      trackColor={{ true: colors.primary, false: colors.borderStrong }}
      ios_backgroundColor={colors.borderStrong}
      thumbColor={value ? colors.textInverse : colors.surfaceRaised}
      // Web only (react-native-web): its "on" thumb is otherwise teal.
      {...({ activeThumbColor: colors.textInverse } as object)}
      {...rest}
    />
  );
}
