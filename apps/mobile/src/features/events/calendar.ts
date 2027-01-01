import type { HostedEvent } from '@nexa/api-contract';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Hands the server's calendar file to the phone's calendar apps. False: this phone can't. */
export async function shareCalendarFile(calendar: HostedEvent['calendar']): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const dir = new Directory(Paths.cache, 'exports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, 'event.ics');
  if (file.exists) file.delete();
  file.create();
  file.write(calendar.ics);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/calendar',
    UTI: 'com.apple.ical.ics',
  });
  return true;
}
