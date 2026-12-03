// Same design tokens as the app: the shared preset from @nexa/ui (also used by NativeWind).
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('@nexa/ui/tailwind-preset')],
  theme: {
    extend: {
      maxWidth: { page: '640px' },
      // TEMPORARY (UI polish Phase 3 moves the web pages to Nexa Bogle without weights).
      // The shared preset has no weight classes; these keep the pages as they are until then.
      fontWeight: { medium: '500', semibold: '600', bold: '700' },
    },
  },
};
