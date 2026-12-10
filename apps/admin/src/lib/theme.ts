import { colorVar, lightColors, type ThemeColors } from '@nexa/ui';

/** The same semantic colour variables as the app and the public web (bg-surface → var(…)). */
export const themeCss = `:root{${(Object.keys(lightColors) as (keyof ThemeColors)[])
  .map((key) => `${colorVar(key)}:${lightColors[key]}`)
  .join(';')}}`;

export function applyTheme(doc: Document = document) {
  const style = doc.createElement('style');
  style.setAttribute('data-nexa-theme', '');
  style.textContent = themeCss;
  doc.head.appendChild(style);
}
