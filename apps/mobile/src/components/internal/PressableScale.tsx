import { forwardRef, type ComponentRef } from 'react';
import { Pressable, type PressableProps } from 'react-native';
import { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { useMotion } from '@/lib/motion/use-motion';

import { AnimatedPressable } from './animated';

export type PressableScaleProps = Omit<PressableProps, 'style'> & {
  className?: string;
  /** Pressed scale; default from the motion tokens (0.97). Reduce Motion: a quick dim instead. */
  scaleTo?: number;
};

/**
 * Pressable with the app's press feedback: a snappy spring down to 0.97 and back, on the UI
 * thread. With Reduce Motion it dims slightly instead of scaling.
 */
export const PressableScale = forwardRef<ComponentRef<typeof Pressable>, PressableScaleProps>(
  function PressableScale({ scaleTo, onPressIn, onPressOut, className, ...rest }, ref) {
    const m = useMotion();
    const pressed = useSharedValue(0);
    const target = m.reduced ? 1 : (scaleTo ?? m.pressScale);

    const style = useAnimatedStyle(() => ({
      transform: [{ scale: 1 - (1 - target) * pressed.get() }],
      opacity: m.reduced ? 1 - 0.2 * pressed.get() : 1,
    }));

    return (
      <AnimatedPressable
        ref={ref}
        className={className}
        style={style}
        onPressIn={(e) => {
          pressed.set(
            m.reduced ? withTiming(1, m.timing('micro')) : withSpring(1, m.spring('snappy')),
          );
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          pressed.set(
            m.reduced ? withTiming(0, m.timing('short')) : withSpring(0, m.spring('snappy')),
          );
          onPressOut?.(e);
        }}
        {...rest}
      />
    );
  },
);
