import { fontFamily, typeScale, type Theme } from '@nexa/ui';

import { useTheme } from './ThemeProvider';

/**
 * Native stack options that follow the theme: header colours and type, and the screen
 * background (no white flash behind screens in dark mode). Nested stacks don't inherit their
 * parent's options, so every Stack layout spreads these.
 */
export function stackOptions(theme: Theme) {
  const { colors } = theme;
  return {
    headerStyle: { backgroundColor: colors.bg },
    headerTintColor: colors.text,
    headerShadowVisible: false,
    headerTitleStyle: {
      fontFamily: fontFamily.display,
      fontSize: typeScale.subheading.size,
      color: colors.text,
    },
    contentStyle: { backgroundColor: colors.bg },
  };
}

export function useStackOptions() {
  return stackOptions(useTheme());
}
