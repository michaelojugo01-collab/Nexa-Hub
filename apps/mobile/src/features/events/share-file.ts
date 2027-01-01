import type { HostedEvent } from '@nexa/api-contract';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Hands a small file to another app. A personal one (a guest list) leaves no copy with us.
 * False: this phone can't share files.
 */
export async function shareTextFile(f: {
  name: string;
  text: string;
  mimeType: string;
  uti: string;
  personal?: boolean;
}): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const dir = new Directory(Paths.cache, 'exports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, f.name.replace(/[^\w.-]/g, '_'));
  if (file.exists) file.delete();
  file.create();
  file.write(f.text);
  try {
    await Sharing.shareAsync(file.uri, { mimeType: f.mimeType, UTI: f.uti });
  } finally {
    if (f.personal && file.exists) file.delete();
  }
  return true;
}

/** Hands the server's calendar file to the phone's calendar apps. */
export const shareCalendarFile = (calendar: HostedEvent['calendar']) =>
  shareTextFile({
    name: 'event.ics',
    text: calendar.ics,
    mimeType: 'text/calendar',
    uti: 'com.apple.ical.ics',
  });
