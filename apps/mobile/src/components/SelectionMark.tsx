import { useEffect } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { Animated } from './internal/animated';

type SelectionMarkProps = {
  kind: 'radio' | 'checkbox';
  selected: boolean;
  disabled?: boolean;
  className?: string;
};

/**
 * The circle or box at the side of a choice row. Purely visual: the row itself is the
 * pressable with accessibilityRole "radio"/"checkbox" and its state. The dot or check springs
 * in (Reduce Motion: fades). "On" is the primary contrast colour.
 */
export function SelectionMark({ kind, selected, disabled, className }: SelectionMarkProps) {
  const { colors } = useTheme();
  const m = useMotion();
  const on = useSharedValue(selected ? 1 : 0);

  useEffect(() => {
    on.set(
      m.reduced
        ? withTiming(selected ? 1 : 0, m.timing('short'))
        : withSpring(selected ? 1 : 0, m.spring('snappy')),
    );
  }, [selected, m, on]);

  const inner = useAnimatedStyle(() => ({
    opacity: Math.min(on.get(), 1),
    transform: [{ scale: m.reduced ? 1 : 0.4 + 0.6 * on.get() }],
  }));

  return (
    <View
      accessible={false}
      className={cn(
        'h-6 w-6 items-center justify-center border-2',
        kind === 'radio' ? 'rounded-full' : 'rounded-sm',
        selected ? 'border-primary' : 'border-border-strong',
        disabled && 'opacity-40',
        className,
      )}>
      <Animated.View
        style={[kind === 'checkbox' ? { position: 'absolute', top: -2, left: -2 } : null, inner]}
        className={cn(
          'items-center justify-center bg-primary',
          kind === 'radio' ? 'h-3 w-3 rounded-full' : 'h-6 w-6 rounded-sm',
        )}>
        {kind === 'checkbox' ? (
          <Svg width={16} height={16} viewBox="0 0 24 24">
            <Path
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke={colors.textInverse}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        ) : null}
      </Animated.View>
    </View>
  );
}
