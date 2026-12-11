import { spacing } from '@nexa/ui';
import { useEffect } from 'react';
import Reanimated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import { useMotion } from '@/lib/motion/use-motion';
import { useTheme } from '@/theme/ThemeProvider';

const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);
const RING = 2 * Math.PI * 42; // circumference of r = 42 in a 100 box

/**
 * The checklist's progress ring, chrome on a quiet track. `percent` is the server's
 * (`progressPercent`); the ring only draws it. Changes animate (Reduce Motion: they jump).
 * Decorative: the label next to it ("3 of 8 done") carries the meaning.
 */
export function ProgressRing({ percent, testID }: { percent: number; testID?: string }) {
  const theme = useTheme();
  const m = useMotion();
  const g = theme.gradients.chrome;
  const shown = useSharedValue(percent);

  useEffect(() => {
    shown.set(m.reduced ? percent : withTiming(percent, m.timing('long', 'out')));
  }, [percent, m, shown]);

  const props = useAnimatedProps(() => ({
    strokeDashoffset: RING * (1 - Math.min(100, Math.max(0, shown.get())) / 100),
  }));
  const size = spacing[12];

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}>
      <Defs>
        <LinearGradient id="ring-chrome" x1="0" y1="0" x2="1" y2="1">
          {g.colors.map((c, i) => (
            <Stop key={i} offset={g.locations?.[i] ?? i / (g.colors.length - 1)} stopColor={c} />
          ))}
        </LinearGradient>
      </Defs>
      <Circle cx={50} cy={50} r={42} fill="none" stroke={theme.colors.border} strokeWidth={10} />
      <AnimatedCircle
        cx={50}
        cy={50}
        r={42}
        fill="none"
        stroke="url(#ring-chrome)"
        strokeWidth={10}
        strokeLinecap="round"
        strokeDasharray={RING}
        animatedProps={props}
        transform="rotate(-90 50 50)"
      />
    </Svg>
  );
}
