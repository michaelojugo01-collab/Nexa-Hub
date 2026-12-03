import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';
import { useMotion } from '@/lib/motion/use-motion';

import { Animated } from './internal/animated';
import { ChromeGradient } from './internal/ChromeGradient';
import { Text } from './Text';

type Option<T extends string> = { value: T; label: string };

type SegmentedControlProps<T extends string> = {
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  /** Each segment gets `${testID}-${value}` */
  testID: string;
  accessibilityLabel?: string;
};

const PAD = 4;

/**
 * Two to four mutually exclusive views of the same thing. A chrome indicator slides to the
 * selected segment on a snappy spring (Reduce Motion: it fades across instead).
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className,
  testID,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const m = useMotion();
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const segW = useSharedValue(0);
  const pos = useSharedValue(index);
  const fade = useSharedValue(1);

  useEffect(() => {
    if (m.reduced) {
      pos.set(index);
      fade.set(0);
      fade.set(withTiming(1, m.timing('short')));
    } else {
      pos.set(withSpring(index, m.spring('snappy')));
    }
  }, [index, m, pos, fade]);

  const indicator = useAnimatedStyle(() => ({
    width: segW.get(),
    opacity: segW.get() ? fade.get() : 0,
    transform: [{ translateX: pos.get() * segW.get() }],
  }));

  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => segW.set((e.nativeEvent.layout.width - PAD * 2) / options.length)}
      style={{ padding: PAD }}
      className={cn('flex-row rounded-full bg-surface-muted', className)}>
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', top: PAD, bottom: PAD, left: PAD }, indicator]}
        className="overflow-hidden rounded-full">
        <ChromeGradient kind="chrome" style={StyleSheet.absoluteFill} />
      </Animated.View>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={`${testID}-${o.value}`}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              if (selected) return;
              haptics.selection();
              onChange(o.value);
            }}
            className="min-h-10 flex-1 items-center justify-center rounded-full px-2">
            <Text
              numberOfLines={1}
              className={cn(
                'font-display text-label uppercase',
                selected ? 'text-on-chrome' : 'text-text-muted',
              )}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
