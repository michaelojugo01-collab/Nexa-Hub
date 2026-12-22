import { forwardRef, type ComponentRef } from 'react';
import { Pressable, type PressableProps } from 'react-native';
import { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { useMotion } from '@/lib/motion/use-motion';

import { AnimatedPressable } from './animated';

export type PressableScaleProps = Omit<PressableProps, 'style'> & {
  className?: string;
  /** Pressed scale; default from the motion tokens (0.97). Reduce Motion: a quick dim instead. */
  scaleTo?: number;
  /**
   * Looks unavailable. The animated style owns opacity, so an `opacity-*` class here would be
   * overridden: use this instead.
   */
  dimmed?: boolean;
};

const DIMMED = 0.4;

/**
 * Pressable with the app's press feedback: a snappy spring down to 0.97 and back, on the UI
 * thread. With Reduce Motion it dims slightly instead of scaling.
 */
export const PressableScale = forwardRef<ComponentRef<typeof Pressable>, PressableScaleProps>(
  function PressableScale(
    { scaleTo, dimmed = false, onPressIn, onPressOut, className, ...rest },
    ref,
  ) {
    const m = useMotion();
    const pressed = useSharedValue(0);
    const target = m.reduced ? 1 : (scaleTo ?? m.pressScale);
    // Only the Reduce Motion dim sets opacity: an inline opacity would override the caller's
    // class (a disabled Button's opacity-40), so it is left out otherwise.
    const dims = m.reduced && !rest.disabled;

    const style = useAnimatedStyle(() => {
      if (dims) return { transform: [{ scale: 1 }], opacity: 1 - 0.2 * pressed.get() };
      const transform = [{ scale: 1 - (1 - target) * pressed.get() }];
      return dimmed ? { transform, opacity: DIMMED } : { transform };
    });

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
