import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

type GradientProps = {
  /**
   * chrome: polished metal (wordmark, chrome badges, verified rings).
   * sheen: a soft light band (press sheen, success sweep). premium: quiet card surface.
   * Use sparingly: two or three per screen at most, never in long lists.
   */
  kind?: 'chrome' | 'sheen' | 'premium';
  className?: string;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  testID?: string;
};

/** The design tokens' gradients. Internal building block, not a public component. */
export function ChromeGradient({
  kind = 'chrome',
  className,
  style,
  children,
  testID,
}: GradientProps) {
  const g = useTheme().gradients[kind];
  return (
    <LinearGradient
      testID={testID}
      colors={g.colors}
      locations={g.locations}
      start={g.start}
      end={g.end}
      className={className}
      style={style}>
      {children}
    </LinearGradient>
  );
}
