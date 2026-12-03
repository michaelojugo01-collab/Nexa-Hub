import { useEffect, useRef } from 'react';
import { Pressable } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';
import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { Animated } from './internal/animated';
import { Text } from './Text';

type ChipProps = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** Shows a × and calls this (filter chips you can remove) */
  onRemove?: () => void;
  disabled?: boolean;
  className?: string;
  testID?: string;
  accessibilityLabel?: string;
  /** "checkbox" for pick-several lists (announced as checked); default "button" */
  accessibilityRole?: 'button' | 'checkbox';
};

/**
 * Filter or choice chip. Selected: the primary contrast colour with a check; the change has a
 * small spring and a selection tick. 40 tall with a 48 touch area.
 */
export function Chip({
  label,
  selected = false,
  onPress,
  onRemove,
  disabled = false,
  className,
  testID,
  accessibilityLabel,
  accessibilityRole = 'button',
}: ChipProps) {
  const { colors } = useTheme();
  const m = useMotion();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (m.reduced) return;
    scale.set(withSequence(withTiming(0.94, m.timing('micro')), withSpring(1, m.spring('snappy'))));
  }, [selected, m, scale]);

  const tone = selected ? colors.textInverse : colors.text;

  return (
    <Animated.View style={style} className={className}>
      <Pressable
        testID={testID}
        disabled={disabled}
        hitSlop={4}
        onPress={() => {
          haptics.selection();
          (onRemove ?? onPress)?.();
        }}
        accessibilityRole={accessibilityRole}
        accessibilityState={
          accessibilityRole === 'checkbox'
            ? { checked: selected, disabled }
            : { selected, disabled }
        }
        accessibilityLabel={accessibilityLabel ?? (onRemove ? `Remove ${label}` : label)}
        className={cn(
          'h-10 flex-row items-center gap-1.5 rounded-full border px-4',
          selected ? 'border-primary bg-primary' : 'border-border-strong bg-surface',
          disabled && 'opacity-40',
        )}>
        {selected && !onRemove ? (
          <Svg width={14} height={14} viewBox="0 0 24 24">
            <Path
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke={tone}
              strokeWidth={2.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        ) : null}
        <Text
          numberOfLines={1}
          className={cn('text-body-sm', selected ? 'text-text-inverse' : 'text-text')}>
          {label}
        </Text>
        {onRemove ? (
          <Svg width={14} height={14} viewBox="0 0 24 24">
            <Path d="M7 7l10 10M17 7L7 17" stroke={tone} strokeWidth={2.4} strokeLinecap="round" />
          </Svg>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}
