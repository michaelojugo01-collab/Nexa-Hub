import { ApiError, type ImportKind, type UploadTicket } from '@nexa/api-contract';
import { File } from 'expo-file-system';

import { api, mockImports } from '@/lib/api/client';
import { config } from '@/lib/config';
import { useMockControl } from '@/mocks/mock-control';

import { readCsvBytes, type PickedCsv } from './pick-csv';

const uploadFailed = () =>
  new ApiError(0, {
    code: 'UPLOAD_FAILED',
    message: 'The upload didn’t finish. Check your connection and try again.',
  });

/**
 * R2: ask for a pre-signed URL (the server checks name, type and size), PUT the CSV straight to
 * private storage, return the upload id. The server reads the file; the app never parses it.
 */
export async function uploadImportFile(
  kind: ImportKind,
  file: PickedCsv,
  consentId: string | null,
  onProgress?: (fraction: number) => void,
) {
  // Mock mode reads the bytes first: the mock "storage" gets them, like the real one would.
  const bytes = mockImports ? await readCsvBytes(file) : null;
  const ticket = await api.requestImportUpload({
    kind,
    fileName: file.name,
    contentType: file.contentType,
    sizeBytes: Math.max(1, bytes ? bytes.length : file.sizeBytes),
    consentId,
  });
  if (bytes) await simulatePut(ticket, bytes, onProgress);
  else await put(ticket, file, onProgress);
  onProgress?.(1);
  return ticket.uploadId;
}

async function put(ticket: UploadTicket, file: PickedCsv, onProgress?: (fraction: number) => void) {
  try {
    const result = await new File(file.uri).upload(ticket.uploadUrl, {
      httpMethod: ticket.method,
      headers: ticket.headers,
      onProgress: ({ bytesSent, totalBytes }) =>
        onProgress?.(totalBytes > 0 ? bytesSent / totalBytes : 0),
    });
    if (result.status < 200 || result.status >= 300) throw uploadFailed();
  } catch (error) {
    throw error instanceof ApiError ? error : uploadFailed();
  }
}

/** Mock mode: a short upload with progress; the Dev settings switch makes it fail. */
async function simulatePut(
  ticket: UploadTicket,
  bytes: Uint8Array,
  onProgress?: (fraction: number) => void,
) {
  const durationMs = config.mockDelayMs * 2;
  const steps = durationMs > 0 ? 10 : 0;
  for (let i = 1; i <= steps; i++) {
    await new Promise((resolve) => setTimeout(resolve, durationMs / steps));
    onProgress?.(i / steps);
  }
  const control = useMockControl.getState();
  if (control.uploadsFail || control.offline) throw uploadFailed();
  const res = await mockImports!.receiveUpload(ticket.uploadId, bytes);
  if (res.status !== 200) throw uploadFailed();
}
