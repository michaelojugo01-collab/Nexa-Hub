import type { ImportFileLink } from '@nexa/api-contract';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { mockImports } from '@/lib/api/client';

/**
 * R2: the template or a report from its short-lived signed URL into the app's cache, then the
 * OS share sheet (save to Files, open in Sheets, send). The URL is used once, never kept.
 * Mock mode: the mock server serves the CSV text. Web: `import-file.web.ts`.
 */
export async function shareImportFile(link: ImportFileLink) {
  const dir = new Directory(Paths.cache, 'imports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const dest = new File(dir, link.fileName);
  if (dest.exists) dest.delete();
  if (mockImports) {
    const text = await mockImports.fileText(link.url);
    if (text === null) throw new Error('The link expired. Try again.');
    dest.create();
    dest.write(text);
  } else {
    await File.downloadFileAsync(link.url, dest, { idempotent: true });
  }
  await Sharing.shareAsync(dest.uri, {
    mimeType: 'text/csv',
    dialogTitle: link.fileName,
    UTI: 'public.comma-separated-values-text',
  });
}
