import type { StatementFile } from '@nexa/api-contract';
import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { mockEarnings } from '@/lib/api/client';

/**
 * Gets a statement from its short-lived signed URL into the app's cache, then hands it to the
 * OS share sheet (open, save, print, send). The URL is used once and never kept or logged.
 *
 * Mock mode: the mock server serves CSV text, or HTML that expo-print turns into the PDF here
 * (the real backend sends the PDF itself).
 */
export async function downloadStatement(file: StatementFile): Promise<string> {
  const dir = new Directory(Paths.cache, 'statements');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const dest = new File(dir, file.fileName);
  if (dest.exists) dest.delete();

  const mock = mockEarnings?.statementContent(file.url);
  if (mockEarnings) {
    if (!mock) throw new Error('The statement link expired. Try again.');
    if (mock.format === 'csv') {
      dest.create();
      dest.write(mock.body);
      return dest.uri;
    }
    const { uri } = await Print.printToFileAsync({ html: mock.body });
    new File(uri).copy(dest);
    return dest.uri;
  }
  const downloaded = await File.downloadFileAsync(file.url, dest, { idempotent: true });
  return downloaded.uri;
}

export async function shareStatement(uri: string, file: StatementFile) {
  await Sharing.shareAsync(uri, {
    mimeType: file.contentType,
    dialogTitle: file.fileName,
    UTI:
      file.contentType === 'application/pdf'
        ? 'com.adobe.pdf'
        : 'public.comma-separated-values-text',
  });
}
