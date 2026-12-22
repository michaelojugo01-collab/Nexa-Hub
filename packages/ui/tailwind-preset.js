// Tailwind/NativeWind preset generated from the TS tokens (loaded through Tailwind's jiti).
// It REPLACES Tailwind's default colours, spacing, radius, font sizes, families and weights,
// so only Nexa tokens exist as classes (e.g. `bg-red-500` and `font-bold` compile to nothing).
const {
  colorVar,
  darkColors,
  spacing,
  layout,
  radius,
  fontSize,
  fontFamily,
  typeScale,
  toKebab,
} = require('./src/index.ts');

const px = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, `${v}px`]));

// Semantic colours point at CSS variables so the theme (dark or light) swaps them at runtime.
const colors = Object.fromEntries(
  Object.keys(darkColors).map((key) => [toKebab(key), `var(${colorVar(key)})`]),
);

// The type scale as size classes: text-title, text-label, text-body-sm … (size, line height,
// letter spacing). Family: font-display (Nexa Bogle) or none (system font). Accent styles are
// left out on purpose: Black Ops One is only reachable through AccentText.
const typeSizes = Object.fromEntries(
  Object.entries(typeScale)
    .filter(([, t]) => t.family !== 'accent')
    .map(([k, t]) => [
      toKebab(k),
      [`${t.size}px`, { lineHeight: `${t.lineHeight}px`, letterSpacing: `${t.letterSpacing}px` }],
    ]),
);

/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    colors: { transparent: 'transparent', ...colors },
    // `px`: hairlines (`h-px`, `w-px`).
    spacing: { ...px(spacing), px: '1px' },
    borderRadius: px(radius),
    fontSize: {
      ...Object.fromEntries(
        Object.entries(fontSize).map(([k, [size, lineHeight]]) => [
          k,
          [`${size}px`, { lineHeight: `${lineHeight}px` }],
        ]),
      ),
      ...typeSizes,
    },
    // Only Nexa Bogle has a class; body text uses the system font (no class).
    fontFamily: { display: [fontFamily.display] },
    // Nexa Bogle has one weight: no weight classes exist (see packages/ui/fonts/README.md).
    fontWeight: {},
    extend: {
      // The few shapes screens need, as tokens (arbitrary values like aspect-[4/3] are linted).
      aspectRatio: { '4/3': '4 / 3', '3/1': '3 / 1', '9/16': '9 / 16' },
      // Cards with a fixed width (the spacing scale stops at 160).
      width: {
        rail: `${layout.railCardWidth}px`,
        'chat-card': `${layout.chatCardWidth}px`,
        'post-card': `${layout.postCardWidth}px`,
      },
      // Long lists in a sheet scroll instead of growing past the screen.
      maxHeight: {
        'sheet-list': `${layout.sheetListMaxHeight}px`,
        'sheet-search': `${layout.sheetSearchMaxHeight}px`,
      },
      // Chat bubbles and notes: at most 4/5 of the row.
      maxWidth: { '1/2': '50%', '4/5': '80%' },
    },
  },
};
