/**
 * Raw palette. Components never use these directly: they use the semantic roles in
 * ./theme.ts (NativeWind classes like `bg-surface`, or useTheme() for props).
 *
 * Brand (owner's decision, 2026-12-03): BLACK, WHITE and CHROME. No red, no gold.
 * The only other hues are the four muted status colours, used for status only.
 */
export const palette = {
  black: '#050607',
  white: '#FFFFFF',

  /** Graphite: a cool neutral scale for surfaces, text, borders and dividers. */
  graphite: {
    50: '#F5F6F7',
    100: '#ECEEF0',
    150: '#E1E4E7',
    200: '#D3D7DB',
    300: '#BCC1C7',
    400: '#9AA0A8',
    500: '#7A8089',
    550: '#6A7079',
    600: '#5D636C',
    700: '#454A51',
    800: '#2E3237',
    850: '#24272B',
    900: '#1B1D20',
    925: '#141618',
    950: '#0E0F11',
    975: '#08090A',
  },

  /** Chrome: polished metallic silvers, cooler and brighter than graphite. */
  chrome: {
    50: '#F7F8FA',
    100: '#EEF1F4',
    200: '#E0E4E9',
    300: '#CBD1D8',
    400: '#B1B8C1',
    500: '#959DA7',
    600: '#79818B',
    700: '#5F666F',
    800: '#464C54',
  },

  /** Status only (never decoration), always with an icon and text. Muted to sit beside chrome. */
  green: { light: '#1E7A48', lightBg: '#E7F4EC', dark: '#62C391', darkBg: '#10231A' },
  amber: { light: '#8F570B', lightBg: '#FAF0DF', dark: '#E2B061', darkBg: '#271E0E' },
  red: { light: '#B3261E', lightBg: '#FBEAE9', dark: '#F08A84', darkBg: '#2B1514' },
  blue: { light: '#2558A8', lightBg: '#E8EFFA', dark: '#83AEEA', darkBg: '#121E30' },
} as const;

type Gradient = {
  colors: readonly [string, string, ...string[]];
  locations: readonly [number, number, ...number[]];
  start: { x: number; y: number };
  end: { x: number; y: number };
};

/**
 * Chrome gradients. Use sparingly (two or three per screen at most, never in long lists):
 * each one is a native view to draw on low-end phones. Every use has a flat fallback colour
 * (`accent`).
 */
export const gradients = {
  /** Polished metal: the wordmark, chrome badges, verified rings, premium highlights. */
  chrome: {
    colors: ['#7D858F', '#D7DCE2', '#F7F8FA', '#A7AFB8', '#E8EBEF', '#8A929C'],
    locations: [0, 0.22, 0.4, 0.56, 0.78, 1],
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },
  /** A soft light band swept across a surface: the primary button's press sheen, success moments. */
  sheen: {
    colors: ['rgba(255,255,255,0)', 'rgba(255,255,255,0.45)', 'rgba(255,255,255,0)'],
    locations: [0, 0.5, 1],
    start: { x: 0, y: 0.5 },
    end: { x: 1, y: 0.5 },
  },
} as const satisfies Record<string, Gradient>;

/** Premium surface (earnings card, celebration cards): a quiet diagonal shift per theme. */
export const premiumSurface = {
  light: {
    colors: ['#FFFFFF', '#EEF1F4', '#FFFFFF'],
    locations: [0, 0.55, 1],
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },
  dark: {
    colors: ['#202328', '#131518', '#1B1E22'],
    locations: [0, 0.55, 1],
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },
} as const satisfies Record<string, Gradient>;

/** @deprecated use `gradients.chrome` (kept for the web pages until their Phase 3 pass). */
export const chromeGradient = gradients.chrome;

export type { Gradient };
