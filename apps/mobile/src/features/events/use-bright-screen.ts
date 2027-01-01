import * as Brightness from 'expo-brightness';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Platform } from 'react-native';

const TAG = 'ticket';

/**
 * While a ticket's code is on screen: full brightness and no sleeping, so a door can scan it.
 * Android changes only this app's window; iOS changes the phone's, so the old level comes back
 * when the screen closes. Best effort: a phone that refuses still shows the code.
 */
export function useBrightScreen(active: boolean) {
  useFocusEffect(
    useCallback(() => {
      if (!active || Platform.OS === 'web') return;
      let before: number | null = null;
      let open = true;
      void (async () => {
        try {
          before = await Brightness.getBrightnessAsync();
          if (open) await Brightness.setBrightnessAsync(1);
        } catch {
          before = null;
        }
      })();
      void activateKeepAwakeAsync(TAG).catch(() => undefined);
      return () => {
        open = false;
        void deactivateKeepAwake(TAG).catch(() => undefined);
        const restore = Platform.select({
          android: () => Brightness.restoreSystemBrightnessAsync(),
          default: () =>
            before === null ? Promise.resolve() : Brightness.setBrightnessAsync(before),
        });
        void restore().catch(() => undefined);
      };
    }, [active]),
  );
}

/** No sleeping while this screen is open (the door's scanner). */
export function useAwake(tag: string) {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web') return;
      void activateKeepAwakeAsync(tag).catch(() => undefined);
      return () => void deactivateKeepAwake(tag).catch(() => undefined);
    }, [tag]),
  );
}
