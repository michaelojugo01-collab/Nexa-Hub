import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect } from 'react';
import { Pressable } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { cn } from '@/lib/cn';
import { useToastStore, type ToastVariant } from '@/stores/toast-store';
import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { Animated } from './internal/animated';
import { Text } from './Text';

const DURATION_MS = 3500;

const icons = {
  info: 'information-circle',
  success: 'checkmark-circle',
  error: 'alert-circle',
} as const;

type ToastViewProps = {
  message: string;
  variant?: ToastVariant;
  onDismiss?: () => void;
  className?: string;
  testID?: string;
};

/** The toast card itself. Use `toast.show()` to display one; this is exported for the gallery. */
export function Toast({ message, variant = 'info', onDismiss, className, testID }: ToastViewProps) {
  const { colors } = useTheme();
  const iconColor =
    variant === 'success' ? colors.success : variant === 'error' ? colors.error : colors.accent;

  return (
    <Pressable
      testID={testID}
      onPress={onDismiss}
      accessibilityRole="alert"
      accessibilityLabel={message}
      accessibilityHint={onDismiss ? 'Tap to dismiss' : undefined}
      className={cn(
        'min-h-12 flex-row items-center gap-3 rounded-lg bg-primary px-4 py-3',
        className,
      )}>
      <Ionicons name={icons[variant]} size={20} color={iconColor} accessible={false} />
      <Text className="flex-1 text-body-sm text-text-inverse">{message}</Text>
    </Pressable>
  );
}

/** Swipe distances that dismiss: up, or sideways */
const DISMISS_UP = 24;
const DISMISS_SIDE = 80;

/**
 * Renders the current toast from the store (one at a time; the rest wait in a short queue).
 * Drops in from the top, hides itself after 3.5 s, and can be swiped up or sideways.
 * Mounted once in the root layout.
 */
export function ToastHost() {
  const current = useToastStore((s) => s.current);
  const hide = useToastStore((s) => s.hide);
  const insets = useSafeAreaInsets();
  const m = useMotion();
  const x = useSharedValue(0);
  const y = useSharedValue(0);

  useEffect(() => {
    if (!current) return;
    x.set(0);
    y.set(0);
    const timer = setTimeout(hide, DURATION_MS);
    return () => clearTimeout(timer);
  }, [current, hide, x, y]);

  const swipe = usePanGesture({
    runOnJS: false,
    activeOffsetY: [-6, 6],
    activeOffsetX: [-12, 12],
    onUpdate: (e) => {
      'worklet';
      x.set(e.translationX);
      y.set(Math.min(e.translationY, 0)); // only upwards
    },
    onDeactivate: () => {
      'worklet';
      if (y.get() < -DISMISS_UP || Math.abs(x.get()) > DISMISS_SIDE) {
        scheduleOnRN(hide);
      } else {
        x.set(withSpring(0, m.spring('snappy')));
        y.set(withSpring(0, m.spring('snappy')));
      }
    },
  });

  const dragStyle = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(Math.abs(x.get()) / (DISMISS_SIDE * 2), 0.5),
    transform: [{ translateX: x.get() }, { translateY: y.get() }],
  }));

  if (!current) return null;

  return (
    <Animated.View
      key={current.id}
      entering={m.entering('fadeDown')}
      exiting={m.exiting('fadeUp')}
      pointerEvents="box-none"
      style={[{ top: insets.top + 8 }, dragStyle]}
      className="absolute left-4 right-4">
      <GestureDetector gesture={swipe}>
        <Toast
          message={current.message}
          variant={current.variant}
          onDismiss={() => {
            hide();
            current.onPress?.();
          }}
          testID="toast"
        />
      </GestureDetector>
    </Animated.View>
  );
}
