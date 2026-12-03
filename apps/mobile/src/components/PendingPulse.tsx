import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { Animated } from './internal/animated';
import { ChromeGradient } from './internal/ChromeGradient';

/**
 * Calm "we're on it" motion for payment processing and pending: a chrome ring that breathes
 * slowly behind an icon. Never a fast spinner, never anything that looks like an error.
 * Reduce Motion: the ring only fades gently (no scaling).
 */
export function PendingPulse({
  icon = 'shield-checkmark-outline',
  size = 88,
  testID,
}: {
  icon?: ComponentProps<typeof Ionicons>['name'];
  size?: number;
  testID?: string;
}) {
  const { colors } = useTheme();
  const m = useMotion();
  const t = useSharedValue(0);

  useEffect(() => {
    t.set(
      withRepeat(
        withTiming(1, {
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          reduceMotion: ReduceMotion.Never,
        }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(t);
  }, [t]);

  const ring = useAnimatedStyle(() => ({
    opacity: 0.35 + 0.45 * t.get(),
    transform: [{ scale: m.reduced ? 1 : 0.92 + 0.12 * t.get() }],
  }));

  return (
    <View
      style={{ width: size, height: size }}
      className="items-center justify-center"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}>
      <Animated.View
        style={[StyleSheet.absoluteFill, ring]}
        className="overflow-hidden rounded-full">
        <ChromeGradient kind="chrome" style={StyleSheet.absoluteFill} />
      </Animated.View>
      <View
        style={{ width: size - 12, height: size - 12 }}
        className="items-center justify-center rounded-full bg-surface-raised">
        <Ionicons name={icon} size={size * 0.4} color={colors.text} />
      </View>
    </View>
  );
}
