import { ApiError, type UploadTicket, type VerificationDocumentKind } from '@nexa/api-contract';
import { File } from 'expo-file-system';

import { api, mockCompliance } from '@/lib/api/client';
import { config } from '@/lib/config';
import { useMockControl } from '@/mocks/mock-control';

import type { PickedDocument } from './pick-document';

const MAX_BYTES = 10 * 1024 * 1024;

const uploadFailed = () =>
  new ApiError(0, {
    code: 'UPLOAD_FAILED',
    message: 'The upload didn’t finish. Check your connection and try again.',
  });

/**
 * Same single-PUT pattern as store images: ask for a pre-signed URL (the server checks type and
 * size), PUT the file straight to private storage, return the upload id to attach.
 * A camera photo's temporary copy is deleted afterwards (success or not).
 */
export async function uploadVerificationDocument(
  kind: VerificationDocumentKind,
  doc: PickedDocument,
  onProgress?: (fraction: number) => void,
) {
  return sendDocument(
    doc,
    async () => {
      const ticket = await api.requestVerificationUpload({
        kind,
        contentType: doc.contentType,
        sizeBytes: Math.max(1, doc.sizeBytes),
      });
      return { ...ticket, id: ticket.uploadId };
    },
    onProgress,
    mockCompliance ? (id) => mockCompliance!.receiveUpload(id, doc.uri) : undefined,
  );
}

type SendTicket = Pick<UploadTicket, 'uploadUrl' | 'method' | 'headers'> & { id: string };

/**
 * R7 also sends student IDs this way: `start` gets the ticket, `mockReceive` stands in for the
 * storage in mock mode. Never logs the URL or the file.
 */
export async function sendDocument(
  doc: PickedDocument,
  start: () => Promise<SendTicket>,
  onProgress?: (fraction: number) => void,
  mockReceive?: (id: string) => boolean,
) {
  try {
    if (doc.sizeBytes > MAX_BYTES) {
      // Same answer the server gives; checked first so nobody waits for a refused upload.
      throw new ApiError(400, { code: 'FILE_TOO_LARGE', message: 'Documents can be up to 10 MB.' });
    }
    const ticket = await start();
    if (mockReceive) await simulatePut(() => mockReceive(ticket.id), onProgress);
    else await put(ticket, doc, onProgress);
    onProgress?.(1);
    return ticket.id;
  } finally {
    if (doc.fromCamera) {
      try {
        new File(doc.uri).delete();
      } catch {
        // Already gone: nothing to clean up.
      }
    }
  }
}

async function put(
  ticket: SendTicket,
  doc: PickedDocument,
  onProgress?: (fraction: number) => void,
) {
  try {
    const result = await new File(doc.uri).upload(ticket.uploadUrl, {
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
async function simulatePut(receive: () => boolean, onProgress?: (fraction: number) => void) {
  const durationMs = config.mockDelayMs * 2;
  const steps = durationMs > 0 ? 10 : 0;
  for (let i = 1; i <= steps; i++) {
    await new Promise((resolve) => setTimeout(resolve, durationMs / steps));
    onProgress?.(i / steps);
  }
  const control = useMockControl.getState();
  if (control.uploadsFail || control.offline) throw uploadFailed();
  if (!receive()) throw uploadFailed();
}
