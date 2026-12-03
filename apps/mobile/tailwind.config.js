/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  // Themes are CSS variables set by ThemeProvider (dark or light), not `dark:` classes. 'class'
  // stops NativeWind on web from fighting the page's colour scheme (it throws with 'media').
  darkMode: 'class',
  presets: [require('nativewind/preset'), require('@nexa/ui/tailwind-preset')],
};
