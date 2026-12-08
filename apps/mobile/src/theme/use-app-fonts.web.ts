import { fontFamily } from '@nexa/ui';
import { useFonts } from 'expo-font';

/** Web (the dev preview used for screenshots): load the same font files at runtime. */
export function useAppFonts(): boolean {
  useFonts({
    [fontFamily.display]: require('../../../../packages/ui/fonts/nexa-bogle/NexaBogle-Regular.ttf'),
    [fontFamily.accent]: require('../../../../packages/ui/fonts/black-ops-one/BlackOpsOne-Regular.ttf'),
  });
  return true;
}
