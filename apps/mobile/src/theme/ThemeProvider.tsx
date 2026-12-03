import { colorVar, themes, type Theme, type ThemeColors, type ThemeName } from '@nexa/ui';
import { vars } from 'nativewind';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme, View } from 'react-native';

import { useThemePreference } from './theme-preference';

const ThemeContext = createContext<Theme>(themes.dark);

/** Turns semantic colours into the CSS variables the Tailwind preset points at. */
function toCssVars(theme: Theme) {
  return vars(
    Object.fromEntries(
      Object.entries(theme.colors).map(([key, value]) => [
        colorVar(key as keyof ThemeColors),
        value,
      ]),
    ),
  );
}

/**
 * The theme the user sees: their choice in Profile → Appearance, or the phone's setting.
 * Designed dark-first: if the phone doesn't say, dark.
 */
export function useResolvedThemeName(): ThemeName {
  const preference = useThemePreference((s) => s.preference);
  const scheme = useColorScheme();
  if (preference !== 'system') return preference;
  return scheme === 'light' ? 'light' : 'dark';
}

type ThemeProviderProps = {
  /** Forces a theme for this subtree (the Design tab previews both). Default: the user's. */
  name?: ThemeName;
  children: ReactNode;
};

export function ThemeProvider({ name, children }: ThemeProviderProps) {
  const resolved = useResolvedThemeName();
  const theme = themes[name ?? resolved];
  const style = useMemo(() => toCssVars(theme), [theme]);

  return (
    <ThemeContext.Provider value={theme}>
      <View style={[{ flex: 1 }, style]}>{children}</View>
    </ThemeContext.Provider>
  );
}

/** Raw theme values, for props that cannot take a className (icons, gradients, spinners). */
export function useTheme() {
  return useContext(ThemeContext);
}

/**
 * Re-applies the theme's CSS variables. Needed inside portals such as React Native's Modal,
 * which render outside the ThemeProvider's view on web.
 */
export function ThemeScope({ children }: { children: ReactNode }) {
  const theme = useContext(ThemeContext);
  const style = useMemo(() => toCssVars(theme), [theme]);
  return <View style={[{ flex: 1 }, style]}>{children}</View>;
}
