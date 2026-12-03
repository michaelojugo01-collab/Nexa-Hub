import type { ViewStyle } from 'react-native';

import { useTheme } from './ThemeProvider';

/**
 * Elevation as a style: surface step, hairline border and shadow (light) or inner highlight
 * (dark). Levels 0–3 from packages/ui/src/elevation.ts.
 */
export function useElevation(level: 0 | 1 | 2 | 3): ViewStyle {
  const { colors, elevation } = useTheme();
  const e = elevation[level] as {
    surface: 'surface' | 'surfaceRaised';
    border?: 'border' | 'borderStrong';
    boxShadow?: string;
  };
  return {
    backgroundColor: colors[e.surface],
    ...(e.border ? { borderWidth: 1, borderColor: colors[e.border] } : null),
    ...(e.boxShadow ? { boxShadow: e.boxShadow } : null),
  };
}
