import type { StatementFile } from '@nexa/api-contract';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { mockAnalytics } from '@/lib/api/client';

/**
 * Gets an analytics CSV from its short-lived signed URL into the app's cache and opens the
 * share sheet (the F7 statement pattern). The URL is used once, never kept or logged.
 */
export async function downloadExport(file: StatementFile): Promise<string> {
  const dir = new Directory(Paths.cache, 'analytics');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const dest = new File(dir, file.fileName);
  if (dest.exists) dest.delete();
  if (mockAnalytics) {
    const csv = mockAnalytics.exportContent(file.url);
    if (!csv) throw new Error('The export link expired. Try again.');
    dest.create();
    dest.write(csv);
    return dest.uri;
  }
  const downloaded = await File.downloadFileAsync(file.url, dest, { idempotent: true });
  return downloaded.uri;
}

export async function shareExport(uri: string, file: StatementFile) {
  await Sharing.shareAsync(uri, {
    mimeType: 'text/csv',
    dialogTitle: file.fileName,
    UTI: 'public.comma-separated-values-text',
  });
}
