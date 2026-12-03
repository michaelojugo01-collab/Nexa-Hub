import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Reanimated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { haptics } from '@/lib/haptics';
import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

import { AccentText } from './AccentText';
import { Animated } from './internal/animated';
import { Text } from './Text';

const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);
const AnimatedPath = Reanimated.createAnimatedComponent(Path);

const RING = 2 * Math.PI * 44; // circumference of r = 44 in a 100 box
const TICK = 48; // length of the check path

/**
 * A check that draws itself: the chrome ring, then the tick. Success buzz once when it
 * appears. Reduce Motion: it is simply there (a quick fade).
 */
export function SuccessMark({
  size = 96,
  buzz = true,
  testID,
}: {
  size?: number;
  /** Success vibration when it appears (once) */
  buzz?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const m = useMotion();
  const ring = useSharedValue(m.reduced ? 1 : 0);
  const tick = useSharedValue(m.reduced ? 1 : 0);
  const g = theme.gradients.chrome;
  const buzzed = useRef(false);

  useEffect(() => {
    if (buzz && !buzzed.current) {
      buzzed.current = true;
      haptics.success();
    }
    if (m.reduced) return;
    const t = { duration: 450, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never };
    ring.set(withTiming(1, t));
    tick.set(withDelay(300, withTiming(1, { ...t, duration: 300 })));
  }, [m, ring, tick, buzz]);

  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: RING * (1 - ring.get()) }));
  const tickProps = useAnimatedProps(() => ({ strokeDashoffset: TICK * (1 - tick.get()) }));

  return (
    // Decorative: the headline or title next to it says what happened.
    <Animated.View
      entering={m.reduced ? m.entering('fade') : undefined}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="ok-chrome" x1="0" y1="0" x2="1" y2="1">
            {g.colors.map((c, i) => (
              <Stop key={i} offset={g.locations?.[i] ?? i / (g.colors.length - 1)} stopColor={c} />
            ))}
          </LinearGradient>
        </Defs>
        <Circle cx={50} cy={50} r={44} fill={theme.colors.surfaceRaised} />
        <AnimatedCircle
          cx={50}
          cy={50}
          r={44}
          fill="none"
          stroke="url(#ok-chrome)"
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={RING}
          animatedProps={ringProps}
          transform="rotate(-90 50 50)"
        />
        <AnimatedPath
          d="M32 51l12 12 24-26"
          fill="none"
          stroke={theme.colors.text}
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={TICK}
          animatedProps={tickProps}
        />
      </Svg>
    </Animated.View>
  );
}

/** Deterministic "random" in [0, 1) so renders stay pure. */
const rand = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const PIECES = 28;

/** A short chrome and silver confetti burst from the centre (about 1.4 s, once). */
function Confetti() {
  const theme = useTheme();
  const progress = useSharedValue(0);
  const colours = [...theme.gradients.chrome.colors, theme.colors.text, theme.colors.accent];

  useEffect(() => {
    progress.set(
      withDelay(
        250,
        withTiming(1, {
          duration: 1400,
          easing: Easing.out(Easing.quad),
          reduceMotion: ReduceMotion.Never,
        }),
      ),
    );
  }, [progress]);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute inset-0 items-center justify-center">
      {Array.from({ length: PIECES }, (_, i) => (
        <Piece
          key={i}
          i={i}
          progress={progress}
          color={colours[i % colours.length] ?? theme.colors.accent}
        />
      ))}
    </View>
  );
}

function Piece({
  i,
  progress,
  color,
}: {
  i: number;
  progress: SharedValue<number>;
  color: string;
}) {
  const angle = (i / PIECES) * Math.PI * 2 + rand(i, 1) * 0.4;
  const speed = 90 + rand(i, 2) * 90;
  const spin = (rand(i, 3) - 0.5) * 720;
  const wide = rand(i, 4) > 0.5;
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: p === 0 ? 0 : 1 - p * p * p,
      transform: [
        { translateX: Math.cos(angle) * speed * p },
        { translateY: Math.sin(angle) * speed * p + 120 * p * p },
        { rotate: `${spin * p}deg` },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          backgroundColor: color,
          width: wide ? 10 : 6,
          height: wide ? 4 : 8,
        },
        style,
      ]}
      className="rounded-sm"
    />
  );
}

type CelebrationProps = {
  /** Only these two moments celebrate (and use the accent font) */
  place: 'purchase-success' | 'first-sale';
  headline: string;
  message?: string;
  testID?: string;
};

/**
 * Purchase success and first sale: the check draws itself, a short chrome confetti burst,
 * one success buzz and one Black Ops One headline. Reduce Motion: check and words only.
 */
export function Celebration({ place, headline, message, testID }: CelebrationProps) {
  const m = useMotion();
  return (
    <View className="items-center gap-4 py-4" testID={testID}>
      <View className="items-center justify-center">
        {m.decorative ? <Confetti /> : null}
        <SuccessMark />
      </View>
      <Animated.View entering={m.entering('fadeUp', 350)} className="items-center gap-2">
        <AccentText place={place} size="accent" className="text-center">
          {headline}
        </AccentText>
        {message ? <Text className="text-center text-body text-text-muted">{message}</Text> : null}
      </Animated.View>
    </View>
  );
}
