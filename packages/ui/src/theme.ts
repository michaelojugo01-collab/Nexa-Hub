import { gradients, palette, premiumSurface } from './colors';
import { elevation } from './elevation';

/**
 * Semantic colour roles. Components only ever reference these names. Both themes have the
 * same keys; the app is designed dark-first (black, white and chrome look strongest on black)
 * and follows the phone's setting, with a choice in Profile.
 *
 * Contrast (checked by app-tests/contrast.test.ts, table in docs/design/contrast.md):
 * text, textMuted, textSubtle and accentText reach 4.5:1 on bg, surface, surfaceRaised and
 * surfaceMuted; accent and borderStrong reach 3:1 (non-text UI) on bg and surface.
 */
export type ThemeColors = {
  /** Screen background */
  bg: string;
  /** Cards, sheets, inputs (first step up from bg) */
  surface: string;
  /** Raised cards, menus, toasts (second step up) */
  surfaceRaised: string;
  /** Skeletons, pressed rows, chip and segment fills */
  surfaceMuted: string;
  text: string;
  textMuted: string;
  /** Captions, placeholders, timestamps (still 4.5:1) */
  textSubtle: string;
  /** Text on `primary` */
  textInverse: string;
  /** Hairlines and dividers (decorative: no contrast requirement) */
  border: string;
  /** Input outlines, secondary buttons (3:1) */
  borderStrong: string;
  /** The round knob of a switch that is off, on borderStrong (3:1; light in both themes) */
  switchKnob: string;
  /** Main action: the strongest contrast on the surface (white on dark, black on light) */
  primary: string;
  primaryPressed: string;
  /** Flat chrome: active states, indicators, icons, focus rings (3:1, not for small text) */
  accent: string;
  /** Chrome-tinted fill: selected chips, chrome badges, highlights */
  accentMuted: string;
  /** Chrome as text (4.5:1): earnings emphasis, links on dark */
  accentText: string;
  /** Text on chrome (gradient or flat): always dark, in both themes */
  onChrome: string;
  overlay: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  error: string;
  errorBg: string;
  info: string;
  infoBg: string;
};

export const darkColors: ThemeColors = {
  bg: palette.graphite[975],
  surface: palette.graphite[925],
  surfaceRaised: palette.graphite[900],
  surfaceMuted: palette.graphite[850],
  text: palette.graphite[50],
  textMuted: palette.graphite[300],
  textSubtle: palette.graphite[400],
  textInverse: palette.graphite[975],
  border: palette.graphite[850],
  borderStrong: palette.graphite[550],
  switchKnob: palette.graphite[50],
  primary: palette.graphite[50],
  primaryPressed: palette.graphite[200],
  accent: palette.chrome[400],
  accentMuted: palette.graphite[800],
  accentText: palette.chrome[300],
  onChrome: palette.graphite[975],
  overlay: 'rgba(0, 0, 0, 0.64)',
  success: palette.green.dark,
  successBg: palette.green.darkBg,
  warning: palette.amber.dark,
  warningBg: palette.amber.darkBg,
  error: palette.red.dark,
  errorBg: palette.red.darkBg,
  info: palette.blue.dark,
  infoBg: palette.blue.darkBg,
};

export const lightColors: ThemeColors = {
  bg: palette.graphite[50],
  surface: palette.white,
  surfaceRaised: palette.white,
  surfaceMuted: palette.graphite[100],
  text: palette.graphite[975],
  textMuted: palette.graphite[700],
  textSubtle: palette.graphite[600],
  textInverse: palette.white,
  border: palette.graphite[150],
  borderStrong: palette.graphite[500],
  switchKnob: palette.white,
  primary: palette.graphite[975],
  primaryPressed: palette.graphite[800],
  accent: palette.chrome[600],
  accentMuted: palette.chrome[100],
  accentText: palette.chrome[700],
  onChrome: palette.graphite[975],
  overlay: 'rgba(5, 6, 7, 0.48)',
  success: palette.green.light,
  successBg: palette.green.lightBg,
  warning: palette.amber.light,
  warningBg: palette.amber.lightBg,
  error: palette.red.light,
  errorBg: palette.red.lightBg,
  info: palette.blue.light,
  infoBg: palette.blue.lightBg,
};

export const themes = {
  dark: {
    name: 'dark',
    colors: darkColors,
    gradients: { ...gradients, premium: premiumSurface.dark },
    elevation: elevation.dark,
    /** @deprecated use gradients.chrome */
    chromeGradient: gradients.chrome,
  },
  light: {
    name: 'light',
    colors: lightColors,
    gradients: { ...gradients, premium: premiumSurface.light },
    elevation: elevation.light,
    /** @deprecated use gradients.chrome */
    chromeGradient: gradients.chrome,
  },
} as const;

export type ThemeName = keyof typeof themes;
export type Theme = (typeof themes)[ThemeName];

/** `textMuted` → `text-muted`: the Tailwind class suffix for a semantic colour. */
export function toKebab(key: string) {
  return key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/** CSS variable name for a semantic colour, e.g. `--color-text-muted`. */
export function colorVar(key: keyof ThemeColors) {
  return `--color-${toKebab(key)}`;
}
