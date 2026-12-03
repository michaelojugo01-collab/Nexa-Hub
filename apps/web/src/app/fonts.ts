import localFont from 'next/font/local';

/**
 * The app's fonts, from the shared files in packages/ui/fonts (SIL OFL; licences next to them).
 * Nexa Bogle: headings and labels (capitals, one weight). Black Ops One: the wordmark only.
 * Body text stays the system font.
 */
export const nexaBogle = localFont({
  src: '../../../../packages/ui/fonts/nexa-bogle/NexaBogle-Regular.ttf',
  variable: '--font-display',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});

export const blackOpsOne = localFont({
  src: '../../../../packages/ui/fonts/black-ops-one/BlackOpsOne-Regular.ttf',
  variable: '--font-accent',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});
