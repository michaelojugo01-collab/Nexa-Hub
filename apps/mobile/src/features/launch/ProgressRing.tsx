import { spacing } from '@nexa/ui';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';

const RING = 2 * Math.PI * 42; // circumference of r = 42 in a 100 box

/**
 * The checklist's progress ring: a primary arc on a quiet track. `percent` is the server's
 * (`progressPercent`); the ring only draws it. The card's chrome sweep carries the motion when
 * progress grows. Decorative: the label next to it ("3 of 8 done") carries the meaning.
 */
export function ProgressRing({ percent, testID }: { percent: number; testID?: string }) {
  const theme = useTheme();
  const size = spacing[12];
  const offset = RING * (1 - Math.min(100, Math.max(0, percent)) / 100);

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}>
      <Circle cx={50} cy={50} r={42} fill="none" stroke={theme.colors.border} strokeWidth={10} />
      <Circle
        cx={50}
        cy={50}
        r={42}
        fill="none"
        stroke={theme.colors.primary}
        strokeWidth={10}
        strokeLinecap="round"
        strokeDasharray={`${RING} ${RING}`}
        strokeDashoffset={offset}
        transform="rotate(-90 50 50)"
      />
    </Svg>
  );
}
