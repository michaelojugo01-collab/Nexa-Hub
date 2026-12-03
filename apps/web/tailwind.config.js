// Same design tokens as the app: the shared preset from @nexa/ui (also used by NativeWind).
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('@nexa/ui/tailwind-preset')],
  theme: {
    extend: {
      maxWidth: { page: '640px' },
      // The fonts are loaded with next/font (src/app/fonts.ts) under these CSS variables.
      // No weight classes: Nexa Bogle has one weight, and hierarchy comes from size and case.
      fontFamily: {
        display: ['var(--font-display)'],
        // The wordmark only (SiteHeader), like AccentText in the app.
        accent: ['var(--font-accent)'],
      },
    },
  },
};
