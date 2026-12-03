import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { ChromeGradient } from './internal/ChromeGradient';
import { StatusIcon } from './internal/StatusIcon';
import { Text } from './Text';

export type BadgeVariant =
  'neutral' | 'chrome' | 'inverse' | 'success' | 'warning' | 'error' | 'info';

type IconName = ComponentProps<typeof Ionicons>['name'];

type BadgeProps = {
  label: string;
  variant?: BadgeVariant;
  /**
   * Icon before the label. Status variants show their status mark by default (status is never
   * colour alone); pass `null` to drop it, or an Ionicons name for another icon.
   */
  icon?: IconName | null;
  className?: string;
  testID?: string;
  accessibilityLabel?: string;
};

type Tone = 'text' | 'textInverse' | 'success' | 'warning' | 'error' | 'info' | 'onChrome';

const styles: Record<BadgeVariant, { box: string; text: string; tone: Tone; icon?: IconName }> = {
  neutral: { box: 'bg-surface-muted', text: 'text-text', tone: 'text' },
  chrome: { box: '', text: 'text-on-chrome', tone: 'onChrome' },
  inverse: { box: 'bg-primary', text: 'text-text-inverse', tone: 'textInverse' },
  success: {
    box: 'bg-success-bg',
    text: 'text-success',
    tone: 'success',
    icon: 'checkmark-circle',
  },
  warning: { box: 'bg-warning-bg', text: 'text-warning', tone: 'warning', icon: 'time' },
  error: { box: 'bg-error-bg', text: 'text-error', tone: 'error', icon: 'alert-circle' },
  info: { box: 'bg-info-bg', text: 'text-info', tone: 'info', icon: 'information-circle' },
};

const statusKinds = ['success', 'warning', 'error', 'info'] as const;
type StatusKind = (typeof statusKinds)[number];
const isStatus = (v: BadgeVariant): v is StatusKind =>
  (statusKinds as readonly string[]).includes(v);

/**
 * Small status label in Nexa Bogle capitals. `chrome` has the metallic shine: featured and
 * verified only. Status colours always come with an icon.
 */
export function Badge({
  label,
  variant = 'neutral',
  icon,
  className,
  testID,
  accessibilityLabel,
}: BadgeProps) {
  const { colors } = useTheme();
  const s = styles[variant];
  const statusMark = icon === undefined && isStatus(variant);
  const a11y = {
    testID,
    accessible: true,
    accessibilityLabel: accessibilityLabel ?? label,
  };

  const content = (
    <>
      {statusMark ? (
        <StatusIcon kind={variant} color={colors[s.tone]} cutout={colors[`${variant}Bg`]} />
      ) : icon ? (
        <Ionicons name={icon} size={12} color={colors[s.tone]} accessible={false} />
      ) : null}
      <Text className={cn('font-display text-overline uppercase', s.text)}>{label}</Text>
    </>
  );

  if (variant === 'chrome') {
    return (
      <View {...a11y} className={cn('overflow-hidden rounded-full', className)}>
        <ChromeGradient className="flex-row items-center gap-1 px-2 py-0.5">
          {content}
        </ChromeGradient>
      </View>
    );
  }

  return (
    <View
      {...a11y}
      className={cn('flex-row items-center gap-1 rounded-full px-2 py-0.5', s.box, className)}>
      {content}
    </View>
  );
}
