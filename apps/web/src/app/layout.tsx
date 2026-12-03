import { site, siteUrl } from '@nexa/config/site';
import { chromeGradient, colorVar, darkColors, lightColors, type ThemeColors } from '@nexa/ui';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { blackOpsOne, nexaBogle } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: `${site.name} · ${site.tagline}`, template: `%s` },
  description: site.description,
  applicationName: site.name,
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: lightColors.bg },
    { media: '(prefers-color-scheme: dark)', color: darkColors.bg },
  ],
};

const vars = (colors: ThemeColors) =>
  (Object.keys(colors) as (keyof ThemeColors)[])
    .map((key) => `${colorVar(key)}:${colors[key]}`)
    .join(';');

/**
 * The same semantic colour variables the app sets (bg-surface → var(--color-surface)), light
 * or dark from the phone's setting, like the app. Plain CSS, so pages stay cacheable.
 */
const themeCss = `:root{color-scheme:light dark;${vars(lightColors)};--chrome-gradient:linear-gradient(135deg,${chromeGradient.colors
  .map((c, i) => `${c} ${Math.round(chromeGradient.locations[i]! * 100)}%`)
  .join(',')})}@media (prefers-color-scheme: dark){:root{${vars(darkColors)}}}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-NG" className={`${nexaBogle.variable} ${blackOpsOne.variable}`}>
      <head>
        <style>{themeCss}</style>
      </head>
      <body className="min-h-screen bg-bg text-text antialiased">{children}</body>
    </html>
  );
}
