import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { haptics } from '@/lib/haptics';
import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { Animated } from './internal/animated';
import { ChromeGradient } from './internal/ChromeGradient';
import { PressableScale } from './internal/PressableScale';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Spinner in place of the label; the button keeps its width */
  loading?: boolean;
  /** Label turns into a check (e.g. "Saved"); set it briefly after the server says yes */
  success?: boolean;
  disabled?: boolean;
  /** Icon element shown before the label */
  icon?: ReactNode;
  fullWidth?: boolean;
  /** Layout only (flex-1, self-start, mt-2): the button draws itself */
  className?: string;
  testID?: string;
  /** Defaults to `label` */
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

const box: Record<ButtonVariant, string> = {
  primary: 'bg-primary',
  secondary: 'border border-accent bg-transparent',
  ghost: 'bg-transparent',
  destructive: 'border border-error bg-error-bg',
};

const labelTone: Record<ButtonVariant, string> = {
  primary: 'text-text-inverse',
  secondary: 'text-text',
  ghost: 'text-text',
  destructive: 'text-error',
};

// sm is 40 tall but its touch area reaches 48 (hitSlop): tap targets are never under 48.
const sizes: Record<ButtonSize, { box: string; label: string; icon: number; slop?: number }> = {
  sm: { box: 'min-h-10 px-4', label: 'text-overline', icon: 16, slop: 4 },
  md: { box: 'min-h-12 px-6', label: 'text-label', icon: 18 },
  lg: { box: 'min-h-14 px-8', label: 'text-subheading', icon: 20 },
};

/**
 * Pill button. One primary per screen; the rest secondary (chrome outline), ghost or
 * destructive (only for actions that delete or can't be undone).
 * Press: scale 0.97 on a snappy spring, plus a quick chrome sheen on primary, and a light
 * tap of vibration. Reduce Motion: a dim, no scale and no sheen.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  success = false,
  disabled = false,
  icon,
  fullWidth = false,
  className,
  testID,
  accessibilityLabel,
  accessibilityHint,
}: ButtonProps) {
  const { colors } = useTheme();
  const m = useMotion();
  const inactive = disabled || loading;
  const s = sizes[size];

  const width = useSharedValue(0);
  const sheen = useSharedValue(-1);
  const sheenStyle = useAnimatedStyle(() => ({
    opacity: sheen.get() > -1 && sheen.get() < 1 ? 1 : 0,
    transform: [{ translateX: sheen.get() * width.get() }],
  }));

  const pressedTint = useSharedValue(0);
  const tintStyle = useAnimatedStyle(() => ({ opacity: pressedTint.get() }));

  const spinnerColor =
    variant === 'primary'
      ? colors.textInverse
      : variant === 'destructive'
        ? colors.error
        : colors.text;
  const hideLabel = loading || success;

  return (
    <PressableScale
      testID={testID}
      onPress={() => {
        if (variant === 'primary') haptics.tap();
        onPress?.();
      }}
      onPressIn={() => {
        pressedTint.set(withTiming(1, m.timing('micro')));
        if (variant === 'primary' && m.decorative) {
          sheen.set(-1);
          sheen.set(
            withSequence(
              withTiming(-0.6, { duration: 0 }),
              withTiming(1, m.timing('medium', 'inOut')),
            ),
          );
        }
      }}
      onPressOut={() => pressedTint.set(withTiming(0, m.timing('short')))}
      onLayout={(e) => width.set(e.nativeEvent.layout.width)}
      disabled={inactive}
      hitSlop={s.slop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      className={cn(
        'flex-row items-center justify-center overflow-hidden rounded-full',
        s.box,
        box[variant],
        fullWidth && 'w-full',
        disabled && 'opacity-40',
        className,
      )}>
      {/* Pressed tint, under the label */}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, tintStyle]}
        className={variant === 'primary' ? 'bg-primary-pressed' : 'bg-surface-muted'}
      />
      {variant === 'primary' ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, sheenStyle]}>
          <ChromeGradient kind="sheen" style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}

      <View className={cn('flex-row items-center gap-2', hideLabel && 'opacity-0')}>
        {icon}
        <Text className={cn('font-display uppercase', s.label, labelTone[variant])}>{label}</Text>
      </View>

      {loading ? (
        <View
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          className="items-center justify-center">
          <ActivityIndicator
            testID={testID ? `${testID}-spinner` : undefined}
            color={spinnerColor}
          />
        </View>
      ) : success ? (
        <Animated.View
          entering={m.entering('pop')}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          className="items-center justify-center">
          <Svg
            width={s.icon + 4}
            height={s.icon + 4}
            viewBox="0 0 24 24"
            testID={testID ? `${testID}-success` : undefined}
            accessible={false}>
            <Path
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke={spinnerColor}
              strokeWidth={2.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </Animated.View>
      ) : null}
    </PressableScale>
  );
}
