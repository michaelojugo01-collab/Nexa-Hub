/**
 * Typography.
 *
 * - `display`: Nexa Bogle (our build of BBH Bogle, SIL OFL). Capitals only, ONE weight,
 *   condensed, same-width digits. For titles, headers, labels, buttons, tabs, prices, numbers.
 *   NEVER set fontWeight on it (Android can silently swap in the system font); lint blocks it.
 * - `body`: the phone's own font (Roboto / San Francisco) for long and user-written text:
 *   descriptions, chat, helper and error lines, legal text. Also no weights: hierarchy comes
 *   from size, capitals, letter spacing, line height and colour.
 * - `accent`: Black Ops One. Only through `AccentText`, only at 24 px and up, only in the
 *   approved places (wordmark, welcome headline, purchase success, first sale).
 *
 * The family names are the files' PostScript names: what iOS and Android (via the expo-font
 * config plugin, which embeds them at build time) and the web (@font-face) all use.
 */
export const fontFamily = {
  display: 'NexaBogle-Regular',
  accent: 'BlackOpsOne-Regular',
  /** undefined = the platform's system font */
  body: undefined as string | undefined,
} as const;

/** Files (relative to packages/ui) for expo-font's config plugin and the web. */
export const fontFiles = {
  display: 'fonts/nexa-bogle/NexaBogle-Regular.ttf',
  accent: 'fonts/black-ops-one/BlackOpsOne-Regular.ttf',
} as const;

export type TypeStyle = {
  family: keyof typeof fontFamily;
  size: number;
  lineHeight: number;
  /** In pixels (React Native has no em) */
  letterSpacing: number;
  /** Cap for the phone's text-size setting, so big type doesn't break layouts */
  maxScale: number;
};

/**
 * The type scale. Condensed capitals need a little more letter spacing as they get smaller,
 * and small capitals need wide spacing to read as labels. To be tuned on a real low-end phone.
 */
export const typeScale = {
  // Nexa Bogle (capitals)
  hero: { family: 'display', size: 48, lineHeight: 52, letterSpacing: 0.5, maxScale: 1.15 },
  display: { family: 'display', size: 36, lineHeight: 40, letterSpacing: 0.4, maxScale: 1.2 },
  title: { family: 'display', size: 28, lineHeight: 32, letterSpacing: 0.4, maxScale: 1.3 },
  heading: { family: 'display', size: 20, lineHeight: 24, letterSpacing: 0.6, maxScale: 1.4 },
  subheading: { family: 'display', size: 16, lineHeight: 20, letterSpacing: 0.8, maxScale: 1.5 },
  label: { family: 'display', size: 14, lineHeight: 18, letterSpacing: 1.2, maxScale: 1.5 },
  overline: { family: 'display', size: 12, lineHeight: 16, letterSpacing: 1.6, maxScale: 1.5 },
  // System font (sentence case)
  bodyLg: { family: 'body', size: 17, lineHeight: 26, letterSpacing: 0, maxScale: 2 },
  body: { family: 'body', size: 16, lineHeight: 24, letterSpacing: 0, maxScale: 2 },
  bodySm: { family: 'body', size: 14, lineHeight: 20, letterSpacing: 0.1, maxScale: 2 },
  caption: { family: 'body', size: 12, lineHeight: 16, letterSpacing: 0.2, maxScale: 1.8 },
  // Black Ops One (AccentText only)
  accentXl: { family: 'accent', size: 40, lineHeight: 48, letterSpacing: 0.5, maxScale: 1.15 },
  accent: { family: 'accent', size: 28, lineHeight: 36, letterSpacing: 0.3, maxScale: 1.2 },
  accentSm: { family: 'accent', size: 24, lineHeight: 30, letterSpacing: 0.2, maxScale: 1.2 },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof typeScale;

/** Accent styles never go below this size (stencil faces break up when small). */
export const ACCENT_MIN_SIZE = 24;

/**
 * [fontSize, lineHeight] in pixels: the older size classes (text-xs … text-3xl), kept so
 * screens built before the type scale still work. New code uses the type scale classes
 * (text-title, text-label, …) or the Text component's `variant`.
 */
export const fontSize = {
  xs: [12, 16],
  sm: [14, 20],
  base: [16, 24],
  lg: [18, 26],
  xl: [20, 28],
  '2xl': [24, 32],
  '3xl': [30, 38],
} as const;
