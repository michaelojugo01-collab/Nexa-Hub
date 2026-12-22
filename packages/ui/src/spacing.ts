/**
 * 4-point spacing. Key = step, value = pixels (step × 4). Used for padding, margin, gap, and
 * width/height (so h-24 = 96px).
 *
 * The spacing SCALE for layout is 1, 2, 3, 4, 5, 6, 8, 10, 12, 16 (4–64 px). The other keys
 * (0.5, 1.5, 14, 20+) exist for sizes (icons, avatars, images), not for gaps.
 * White space is a feature: when in doubt, add space.
 */
export const spacing = {
  0: 0,
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  14: 56,
  16: 64,
  20: 80,
  24: 96,
  32: 128,
  40: 160,
} as const;

/** Layout rules, in pixels (classes: px-5 = screen padding, gap-8 = between sections). */
export const layout = {
  /** Left and right padding of every screen: px-5 */
  screenPadding: 20,
  /** Between sections of a screen: gap-8 / mt-8 */
  sectionGap: 32,
  /** Between related items in a group: gap-2 to gap-3 */
  itemGap: 8,
  groupGap: 12,
  /** Minimum tap target (48 dp Android, ≥ 44 pt iOS): h-12 / min-h-12; icon buttons use hitSlop */
  minTapTarget: 48,
  /** Space between neighbouring tap targets */
  tapTargetGap: 8,
  /** Width of a wide card in a sideways rail (featured collections): w-rail */
  railCardWidth: 224,
  /** A photo, product or order card inside a chat bubble: w-chat-card */
  chatCardWidth: 224,
  /** A post card in Home's sideways rail: w-post-card */
  postCardWidth: 288,
  /** Tallest a scrolling list in a sheet gets: max-h-sheet-list */
  sheetListMaxHeight: 384,
  /** The same with a search box and the keyboard above and below it: max-h-sheet-search */
  sheetSearchMaxHeight: 320,
} as const;

/** Buttons and chips are pills; cards lg; sheets xl at the top corners. */
export const radius = {
  none: 0,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
} as const;
