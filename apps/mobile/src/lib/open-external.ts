import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { logger } from '@/lib/logger';
import { toast } from '@/stores/toast-store';

/** Only a plain https address with a real host may leave the app from text other people wrote. */
export function isSafeLink(url: string) {
  return /^https:\/\/[^\s/?#@\\]+\.[^\s/?#@\\]+([/?#]\S*)?$/i.test(url);
}

/**
 * Opens a link that a person or the server gave us (an order, a post, a channel, a lesson):
 * https only, so a bad one can't start another app or run something. `inApp` keeps the reader
 * in a browser sheet. Every link in the app opens through here (a test checks).
 */
export async function openExternal(url: string, { inApp = false }: { inApp?: boolean } = {}) {
  if (!isSafeLink(url)) {
    toast.show('This link isn’t safe to open.', 'error');
    return false;
  }
  try {
    if (inApp) await WebBrowser.openBrowserAsync(url);
    else await Linking.openURL(url);
    return true;
  } catch (error) {
    logger.warn('Could not open a link', error);
    toast.show('Couldn’t open that link. Please try again.', 'error');
    return false;
  }
}

/** Opens the phone's dialler with a number the server gave us. */
export async function callPhone(number: string) {
  const digits = number.replace(/[^\d+]/g, '');
  try {
    await Linking.openURL(`tel:${digits}`);
  } catch {
    toast.show('This phone can’t make calls.', 'error');
  }
}
