import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  cancelAnimation,
  Easing,
  makeMutable,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { Animated } from './internal/animated';

type SkeletonProps = {
  /** Size and shape via classes, e.g. "h-4 w-32 rounded-sm" */
  className?: string;
  testID?: string;
};

/**
 * One clock for every skeleton on screen: a screen with 20 blocks runs one animation, and all
 * the blocks shimmer in step. Runs only while at least one skeleton is mounted.
 */
const clock = makeMutable(0);
let users = 0;

function useShimmerClock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    users += 1;
    if (users === 1) {
      clock.value = 0;
      clock.value = withRepeat(
        withTiming(1, {
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          reduceMotion: ReduceMotion.Never,
        }),
        -1,
        false,
      );
    }
    return () => {
      users -= 1;
      if (users === 0) cancelAnimation(clock);
    };
  }, [active]);
}

/** #RRGGBB + alpha (0–1) as #RRGGBBAA */
function alpha(hex: string, a: number) {
  return `${hex.slice(0, 7)}${Math.round(a * 255)
    .toString(16)
    .padStart(2, '0')}`;
}

/**
 * Placeholder block shown while content loads, shaped like the real layout. A soft chrome
 * shimmer passes over it; with Reduce Motion it stays still.
 */
export function Skeleton({ className, testID }: SkeletonProps) {
  const theme = useTheme();
  const m = useMotion();
  const width = useSharedValue(0);
  useShimmerClock(m.decorative);

  const highlight =
    theme.name === 'dark'
      ? alpha(theme.colors.accent, 0.14)
      : alpha(theme.colors.surfaceRaised, 0.75);
  const clear = alpha(highlight, 0);

  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: (clock.value * 2 - 1) * width.get() }],
  }));

  return (
    <View
      testID={testID}
      onLayout={(e) => width.set(e.nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn('overflow-hidden rounded-md bg-surface-muted', className)}>
      {m.decorative ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, sweep]}>
          <LinearGradient
            colors={[clear, highlight, clear]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Lines of text: the last one shorter, like a real paragraph */
export function SkeletonText({ lines = 2, className }: { lines?: number; className?: string }) {
  return (
    <View className={cn('gap-2', className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          className={cn('h-3.5 rounded-sm', i === lines - 1 && lines > 1 ? 'w-2/3' : 'w-full')}
        />
      ))}
    </View>
  );
}

/** Same frame as ProductCard, grid or row */
export function SkeletonProductCard({ layout = 'grid' }: { layout?: 'grid' | 'row' }) {
  if (layout === 'row') {
    return (
      <View className="flex-row items-center gap-3 rounded-lg border border-border bg-surface p-2">
        <Skeleton className="h-20 w-20 rounded-md" />
        <View className="flex-1 gap-2">
          <Skeleton className="h-3 w-16 rounded-sm" />
          <Skeleton className="h-4 w-full rounded-sm" />
          <Skeleton className="h-4 w-20 rounded-sm" />
        </View>
      </View>
    );
  }
  return (
    <View className="overflow-hidden rounded-lg border border-border bg-surface">
      <Skeleton className="aspect-square w-full rounded-sm" />
      <View className="gap-2 p-3">
        <Skeleton className="h-3 w-16 rounded-sm" />
        <Skeleton className="h-4 w-full rounded-sm" />
        <Skeleton className="h-3 w-24 rounded-sm" />
        <Skeleton className="h-4 w-20 rounded-sm" />
      </View>
    </View>
  );
}

/** Same frame as ListItem: icon or avatar, two lines */
export function SkeletonListItem({ avatar = false }: { avatar?: boolean }) {
  return (
    <View className="min-h-14 flex-row items-center gap-3 py-3">
      <Skeleton className={avatar ? 'h-10 w-10 rounded-full' : 'h-6 w-6 rounded-sm'} />
      <View className="flex-1 gap-2">
        <Skeleton className="h-4 w-1/2 rounded-sm" />
        <Skeleton className="h-3 w-3/4 rounded-sm" />
      </View>
    </View>
  );
}

/**
 * Swaps a skeleton for content with a quick crossfade. Wrap the loaded content:
 * `{query.data ? <Appear>…</Appear> : <Skeleton…/>}`. With `index`, list items fade up in
 * turn instead (only the first 6, 30 ms apart); `index={null}` shows the item with no entrance.
 * In lists, get the index from `useEntrance()` so nothing animates while scrolling.
 */
export function Appear({
  children,
  className,
  index,
}: {
  children: ReactNode;
  className?: string;
  index?: number | null;
}) {
  const m = useMotion();
  return (
    <Animated.View
      entering={
        index === undefined ? m.entering('fade') : index === null ? undefined : m.stagger(index)
      }
      className={className}>
      {children}
    </Animated.View>
  );
}
