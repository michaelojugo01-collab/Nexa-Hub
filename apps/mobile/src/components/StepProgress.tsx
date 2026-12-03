import { useEffect } from 'react';
import { View } from 'react-native';
import { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/motion/use-motion';

import { Animated } from './internal/animated';
import { Text } from './Text';

type StepProgressProps = {
  /** 1-based */
  step: number;
  total: number;
  /** The step's name, e.g. "Photo" */
  label?: string;
  className?: string;
  testID?: string;
  /** testID for the label line (kept for existing tests) */
  labelTestID?: string;
};

/**
 * "STEP 2 OF 4 · PHOTO" with a segmented bar: one segment per step, done and current in the
 * primary contrast colour. Every multi-step flow uses this (onboarding, store setup, add
 * product). The current segment fills with a short spring (Reduce Motion: fades).
 */
export function StepProgress({
  step,
  total,
  label,
  className,
  testID,
  labelTestID,
}: StepProgressProps) {
  return (
    <View
      className={cn('gap-2', className)}
      accessibilityRole="progressbar"
      accessibilityLabel={label ? `Step ${step} of ${total}, ${label}` : `Step ${step} of ${total}`}
      accessibilityValue={{ min: 1, max: total, now: step }}
      testID={testID}>
      <Text className="font-display text-overline uppercase text-text-muted" testID={labelTestID}>
        Step {step} of {total}
        {label ? ` · ${label}` : ''}
      </Text>
      <View className="flex-row gap-1.5">
        {Array.from({ length: total }, (_, i) => (
          <Segment key={i} state={i + 1 < step ? 'done' : i + 1 === step ? 'current' : 'todo'} />
        ))}
      </View>
    </View>
  );
}

function Segment({ state }: { state: 'done' | 'current' | 'todo' }) {
  const m = useMotion();
  const fill = useSharedValue(state === 'todo' ? 0 : 1);
  useEffect(() => {
    const to = state === 'todo' ? 0 : 1;
    fill.set(m.reduced ? withTiming(to, m.timing('short')) : withSpring(to, m.spring('gentle')));
  }, [state, m, fill]);
  // Grows from the left: scaleX with a left origin, no width animation.
  const style = useAnimatedStyle(() => ({
    opacity: m.reduced ? fill.get() : 1,
    transform: [{ scaleX: m.reduced ? 1 : fill.get() }],
    transformOrigin: 'left',
  }));
  return (
    <View className="h-1 flex-1 overflow-hidden rounded-full bg-surface-muted">
      <Animated.View style={style} className="h-full w-full rounded-full bg-primary" />
    </View>
  );
}
