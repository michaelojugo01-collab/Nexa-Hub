import { fontFamily } from '@nexa/ui';
import { isRunningInExpoGo } from 'expo';
import { useFonts } from 'expo-font';

/**
 * Development and store builds: the fonts are embedded at build time by the expo-font config
 * plugin (app.json), so there is nothing to load. Expo Go can't embed fonts, so there the same
 * files are loaded at startup; without this the whole interface fell back to the system font.
 * Returns true once the fonts can be used (the splash screen stays up until then).
 */
const inExpoGo = isRunningInExpoGo();

export function useAppFonts(): boolean {
  const [loaded, error] = useFonts(
    inExpoGo
      ? {
          [fontFamily.display]: require('../../../../packages/ui/fonts/nexa-bogle/NexaBogle-Regular.ttf'),
          [fontFamily.accent]: require('../../../../packages/ui/fonts/black-ops-one/BlackOpsOne-Regular.ttf'),
        }
      : {},
  );
  // A font that fails to load must never keep the app on the splash screen.
  return !inExpoGo || loaded || !!error;
}
