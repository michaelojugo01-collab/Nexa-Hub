/**
 * Motion tokens: the only durations, easings and springs the app uses.
 * Nothing in normal use goes above 400 ms. Animate transform and opacity only.
 * Every animation goes through the app's useMotion() helper, which honours Reduce Motion
 * (quick crossfades only: no scaling, spinning, sliding, sheen sweeps or confetti).
 */
export const duration = {
  instant: 0,
  /** Press, toggle */
  micro: 120,
  /** Focus border */
  focus: 150,
  /** Fades, small moves */
  short: 200,
  /** Sheets, cards */
  medium: 300,
  /** Page-level, rare */
  long: 400,
} as const;

/**
 * Cubic-bezier control points [x1, y1, x2, y2]. Never linear, except spinners and progress bars.
 * - out: things entering or responding to a tap
 * - in: things leaving
 * - inOut: moves on screen
 */
export const easing = {
  out: [0.16, 1, 0.3, 1],
  in: [0.4, 0, 1, 1],
  inOut: [0.45, 0, 0.2, 1],
} as const;

/** Springs for press feedback and gestures (start values; tune on a real phone). */
export const spring = {
  /** Press feedback, toggles, checks */
  snappy: { stiffness: 400, damping: 30, mass: 1 },
  /** Sheets, cards settling, gestures */
  gentle: { stiffness: 170, damping: 26, mass: 1 },
} as const;

/** Small, fixed amounts used with the tokens above. */
export const motion = {
  pressScale: 0.97,
  /** First items of a list fade up; nothing animates while scrolling */
  staggerMaxItems: 6,
  staggerStep: 30,
  enterOffset: 8,
  shakeDistance: 6,
} as const;

/** CSS `cubic-bezier(...)` for the web. */
export function cssEasing(key: keyof typeof easing) {
  return `cubic-bezier(${easing[key].join(', ')})`;
}
