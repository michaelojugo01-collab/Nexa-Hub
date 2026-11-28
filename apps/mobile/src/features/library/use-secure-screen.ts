import { addScreenshotListener, usePreventScreenCapture } from 'expo-screen-capture';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { toast } from '@/stores/toast-store';

/**
 * For the reader and the players. Android: FLAG_SECURE while the screen is open (screenshots
 * and screen recordings show a black screen; Recents shows a blank card). iOS can't block
 * screenshots, so when one is taken we show a gentle notice. Content is protected, not
 * unbreakable: a second camera can still film the screen.
 */
export function useSecureScreen(key: string) {
  usePreventScreenCapture(key);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const sub = addScreenshotListener(() =>
      toast.show(
        'Screenshots of paid content carry your name. Please keep them to yourself.',
        'info',
      ),
    );
    return () => sub.remove();
  }, []);
}
