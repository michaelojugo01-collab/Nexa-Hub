import * as ImagePicker from 'expo-image-picker';

/**
 * Where an OS permission stands before we ask (the F9 push pattern: our card first, the OS
 * prompt only after "Continue"; once the OS can't ask again, point to Settings instead).
 *
 * Photos need no soft-ask: the system photo picker (iOS 14+, Android's photo picker) asks for
 * no permission at all, so there is nothing to prime (docs/decisions.md, Phase 4).
 */
export type PermissionStanding = 'granted' | 'ask' | 'blocked';

export async function cameraStanding(): Promise<PermissionStanding> {
  try {
    const p = await ImagePicker.getCameraPermissionsAsync();
    if (p.granted) return 'granted';
    return p.canAskAgain === false || p.status === 'denied' ? 'blocked' : 'ask';
  } catch {
    // Unknown: let the OS decide when the photo is taken.
    return 'ask';
  }
}
