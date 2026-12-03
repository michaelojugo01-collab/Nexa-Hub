import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { PressableScale } from './internal/PressableScale';

type IconButtonProps = {
  icon: ComponentProps<typeof Ionicons>['name'];
  /** Required: an icon has no visible words */
  accessibilityLabel: string;
  onPress?: () => void;
  /** filled: a surface disc behind the icon (on images, in headers) */
  variant?: 'plain' | 'filled';
  disabled?: boolean;
  className?: string;
  testID?: string;
};

/** Icon-only button: always a 48 × 48 touch area, whatever the icon's size. */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'plain',
  disabled = false,
  className,
  testID,
}: IconButtonProps) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      testID={testID}
      className={cn(
        'h-12 w-12 items-center justify-center rounded-full',
        variant === 'filled' && 'bg-surface-raised',
        disabled && 'opacity-40',
        className,
      )}>
      <Ionicons name={icon} size={22} color={colors.text} accessible={false} />
    </PressableScale>
  );
}
