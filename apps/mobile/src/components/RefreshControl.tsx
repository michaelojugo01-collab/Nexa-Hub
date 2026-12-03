import { RefreshControl as RNRefreshControl, type RefreshControlProps } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * Pull to refresh with the brand's touch: a chrome spinner (on a raised disc on Android).
 * Use instead of React Native's own, for every list and screen that refreshes.
 */
export function RefreshControl(
  props: Omit<RefreshControlProps, 'tintColor' | 'colors' | 'progressBackgroundColor'>,
) {
  const { colors } = useTheme();
  return (
    <RNRefreshControl
      tintColor={colors.accent}
      colors={[colors.accent, colors.text]}
      progressBackgroundColor={colors.surfaceRaised}
      {...props}
    />
  );
}
