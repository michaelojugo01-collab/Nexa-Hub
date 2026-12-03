import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { mockServer } from '@/lib/api/client';

const FILE_NAME = 'nexa-hub-data.json';

/**
 * Gets the export from its short-lived link into the app's cache, opens the share sheet, then
 * deletes the copy. The link is used once and never kept or logged.
 * Mock mode: the mock server returns the file's content for its link.
 */
export async function downloadAndShareExport(url: string) {
  const dir = new Directory(Paths.cache, 'exports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const dest = new File(dir, FILE_NAME);
  if (dest.exists) dest.delete();
  try {
    if (mockServer) {
      const content = await mockServer.exportFile(url);
      if (!content) throw new Error('expired');
      dest.create();
      dest.write(JSON.stringify(content, null, 2));
    } else {
      await File.downloadFileAsync(url, dest, { idempotent: true });
    }
    await Sharing.shareAsync(dest.uri, {
      mimeType: 'application/json',
      dialogTitle: FILE_NAME,
      UTI: 'public.json',
    });
  } finally {
    if (dest.exists) dest.delete();
  }
}
