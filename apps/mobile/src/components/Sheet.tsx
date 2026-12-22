import { useEffect, useId, type ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, useWindowDimensions, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from 'react-native-gesture-handler';
import { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/motion/use-motion';
import { ThemeScope } from '@/theme/ThemeProvider';
import { blockGuidance } from '@/lib/guidance/store';

import { AppModal } from './AppModal';
import { Animated } from './internal/animated';
import { Text } from './Text';

type SheetProps = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /**
   * Heights as fractions of the screen, smallest first, e.g. [0.5, 0.9]: the sheet opens at
   * the first and can be dragged between them. Default: as tall as its content.
   */
  snapPoints?: number[];
  className?: string;
  testID?: string;
};

/** Drag distance (share of the sheet's height) or speed that closes it */
const CLOSE_SHARE = 0.25;
const CLOSE_VELOCITY = 1000;

/**
 * Bottom sheet for quick tasks. Opens with a gentle spring over a fading backdrop; drag the
 * top bar down to close (or between snap points); tapping the backdrop or Android's back
 * button closes it; the keyboard pushes it up. Reduce Motion: fades only.
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  snapPoints,
  className,
  testID,
}: SheetProps) {
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const m = useMotion();
  // Guidance (onboarding Phase 4): no floating tip over an open sheet.
  const sheetId = useId();
  useEffect(() => {
    blockGuidance(`sheet${sheetId}`, visible);
    return () => blockGuidance(`sheet${sheetId}`, false);
  }, [visible, sheetId]);

  const snaps = snapPoints?.length ? [...snapPoints].sort((a, b) => a - b) : null;
  const panelH = snaps ? (snaps[snaps.length - 1] ?? 1) * screenH : null;
  // Rest positions (translateY) for each snap point: 0 is fully open.
  const rests = snaps && panelH ? snaps.map((s) => panelH - s * screenH).reverse() : [0];
  const firstRest = rests[rests.length - 1] ?? 0;

  const y = useSharedValue(screenH);
  const start = useSharedValue(0);
  const measured = useSharedValue(panelH ?? screenH);

  useEffect(() => {
    if (!visible) return;
    if (m.reduced) {
      y.set(firstRest); // the Modal's own fade does the work
    } else {
      y.set(screenH);
      y.set(withSpring(firstRest, m.spring('gentle')));
    }
  }, [visible, m, y, firstRest, screenH]);

  const pan = usePanGesture({
    runOnJS: false,
    activeOffsetY: [-8, 8],
    onBegin: () => {
      'worklet';
      start.set(y.get());
    },
    onUpdate: (e) => {
      'worklet';
      // Can't drag above fully open; a little resistance past it.
      const next = start.get() + e.translationY;
      y.set(next < 0 ? next / 4 : next);
    },
    onDeactivate: (e) => {
      'worklet';
      const h = measured.get();
      const lowest = rests[rests.length - 1] ?? 0;
      const pastLowest = y.get() - lowest;
      if (pastLowest > h * CLOSE_SHARE || e.velocityY > CLOSE_VELOCITY) {
        y.set(withTiming(h + lowest, m.timing('short', 'in'), () => scheduleOnRN(onClose)));
        return;
      }
      // Nearest rest point, nudged by the flick direction.
      const target = y.get() + e.velocityY * 0.1;
      let best = rests[0] ?? 0;
      for (const r of rests) if (Math.abs(r - target) < Math.abs(best - target)) best = r;
      y.set(m.reduced ? withTiming(best, m.timing('short')) : withSpring(best, m.spring('gentle')));
    },
  });

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));

  return (
    <AppModal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <ThemeScope>
        <GestureHandlerRootView className="flex-1">
          <KeyboardAvoidingView behavior="padding" className="flex-1 justify-end">
            <Pressable
              testID={testID ? `${testID}-backdrop` : undefined}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              className="absolute inset-0 bg-overlay"
            />
            <Animated.View
              testID={testID}
              accessibilityViewIsModal
              onLayout={(e) => measured.set(e.nativeEvent.layout.height)}
              style={[
                { paddingBottom: Math.max(insets.bottom, 16) },
                panelH ? { height: panelH } : null,
                panelStyle,
              ]}
              className={cn('rounded-t-xl bg-surface-raised px-5', className)}>
              <GestureDetector gesture={pan}>
                <View
                  accessibilityRole="adjustable"
                  accessibilityLabel="Drag to close"
                  className="-mx-5 px-5 pb-1 pt-2">
                  <View className="mb-3 items-center">
                    <View className="h-1 w-10 rounded-full bg-border-strong" />
                  </View>
                  {title ? (
                    <Text
                      accessibilityRole="header"
                      className="mb-3 font-display text-heading text-text">
                      {title}
                    </Text>
                  ) : null}
                </View>
              </GestureDetector>
              {children}
            </Animated.View>
          </KeyboardAvoidingView>
        </GestureHandlerRootView>
      </ThemeScope>
    </AppModal>
  );
}
