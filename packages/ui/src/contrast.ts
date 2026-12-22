import { themes, type ThemeColors, type ThemeName } from './theme';

/** WCAG 2.x relative luminance of a #RRGGBB colour. */
function luminance(hex: string) {
  const v = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(v.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #RRGGBB colours (1–21). */
export function contrastRatio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

type Role = keyof ThemeColors;

/** Every text/background pair the app uses, with the minimum it must reach. */
export const contrastPairs: { fg: Role; bg: Role; min: 3 | 4.5; use: string }[] = [
  ...(['bg', 'surface', 'surfaceRaised', 'surfaceMuted'] as const).flatMap((bg) =>
    (['text', 'textMuted', 'textSubtle', 'accentText'] as const).map((fg) => ({
      fg,
      bg,
      min: 4.5 as const,
      use: 'text',
    })),
  ),
  { fg: 'textInverse', bg: 'primary', min: 4.5, use: 'primary button label' },
  { fg: 'textInverse', bg: 'primaryPressed', min: 4.5, use: 'pressed primary button' },
  { fg: 'text', bg: 'accentMuted', min: 4.5, use: 'selected chip' },
  { fg: 'onChrome', bg: 'accent', min: 4.5, use: 'chrome badge label (darkest flat chrome)' },
  ...(['success', 'warning', 'error', 'info'] as const).flatMap((s) => [
    { fg: s, bg: `${s}Bg` as Role, min: 4.5 as const, use: `${s} banner text` },
    { fg: s, bg: 'surface' as Role, min: 4.5 as const, use: `${s} text` },
    { fg: s, bg: 'bg' as Role, min: 4.5 as const, use: `${s} text` },
  ]),
  { fg: 'accent', bg: 'bg', min: 3, use: 'chrome indicator, icon, focus ring' },
  { fg: 'accent', bg: 'surface', min: 3, use: 'chrome indicator, icon, focus ring' },
  { fg: 'switchKnob', bg: 'borderStrong', min: 3, use: 'switch that is off' },
  { fg: 'borderStrong', bg: 'bg', min: 3, use: 'input outline, secondary button' },
  { fg: 'borderStrong', bg: 'surface', min: 3, use: 'input outline, secondary button' },
];

/** Text on the chrome gradient: checked against its darkest stop. */
export function onChromeGradientRatio(theme: ThemeName) {
  const { colors, gradients } = themes[theme];
  return Math.min(...gradients.chrome.colors.map((c) => contrastRatio(colors.onChrome, c)));
}

export function contrastTable(theme: ThemeName) {
  const colors = themes[theme].colors;
  return contrastPairs.map((p) => {
    const ratio = contrastRatio(colors[p.fg], colors[p.bg]);
    return {
      ...p,
      theme,
      fgColor: colors[p.fg],
      bgColor: colors[p.bg],
      ratio,
      pass: ratio >= p.min,
    };
  });
}
