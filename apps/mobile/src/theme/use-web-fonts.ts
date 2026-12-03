/**
 * iOS and Android: nothing to do. The fonts are embedded at build time by the expo-font
 * config plugin (app.json), so there is no flash of the system font and nothing to wait for.
 * Expo Go can't embed fonts: there the interface falls back to the system font.
 */
export function useWebFonts() {}
