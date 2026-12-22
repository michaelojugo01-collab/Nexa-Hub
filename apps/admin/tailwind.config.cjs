// Same design tokens as the app and the public web: the shared preset from @nexa/ui.
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  presets: [require('@nexa/ui/tailwind-preset')],
  theme: {
    extend: {
      // Desktop layout sizes (the token spacing scale stops at 160 px).
      width: { sidebar: '240px', dialog: '480px', search: '360px' },
      maxWidth: { content: '1280px', dialog: '480px' },
      minWidth: { menu: '200px' },
      maxHeight: { menu: '320px', 'dialog-form': '70vh' },
    },
  },
};
