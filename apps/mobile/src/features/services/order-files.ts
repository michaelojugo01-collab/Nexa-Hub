import {
  ApiError,
  SERVICE_FILE_MAX_BYTES,
  type ServiceFile,
  type ServiceFileUploadRequest,
  type UploadTicket,
} from '@nexa/api-contract';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Linking, Platform } from 'react-native';

import { api, mockServices } from '@/lib/api/client';
import { onSignOut } from '@/lib/auth/sign-out';
import { config } from '@/lib/config';
import { sampleFileUri } from '@/mocks/content-files';
import { useMockControl } from '@/mocks/mock-control';

import { copy } from './copy';

/**
 * R9 order files (a buyer's brief, a seller's delivery): pick, send to a pre-signed URL and
 * open with a fresh 10-minute link. The server checks the type and size and who may open one.
 * Links are never stored, logged or kept after the file opens.
 */

export type PickedFile = { uri: string; name: string; contentType: string; sizeBytes: number };

/** Any file from the phone (the server says which types it takes). */
export async function pickOrderFiles(limit: number): Promise<PickedFile[]> {
  const result = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    multiple: limit > 1,
  });
  if (result.canceled) return [];
  return result.assets.slice(0, limit).map((a) => ({
    uri: a.uri,
    name: a.name,
    contentType: a.mimeType ?? 'application/octet-stream',
    sizeBytes: Math.max(1, a.size ?? 1),
  }));
}

const uploadFailed = () =>
  new ApiError(0, {
    code: 'UPLOAD_FAILED',
    message: 'The upload didn’t finish. Check your connection and try again.',
  });

/** Ask for the URL (the server checks the file), PUT the bytes, return the file as attached. */
export async function uploadOrderFile(
  orderId: string,
  purpose: ServiceFileUploadRequest['purpose'],
  file: PickedFile,
): Promise<ServiceFile> {
  if (file.sizeBytes > SERVICE_FILE_MAX_BYTES) {
    // The server says the same; checked first so nobody waits for a refused upload.
    throw new ApiError(400, { code: 'FILE_TOO_LARGE', message: copy.files.tooBig });
  }
  const ticket = await api.requestServiceFileUpload({
    orderId,
    purpose,
    fileName: file.name,
    contentType: file.contentType,
    sizeBytes: file.sizeBytes,
  });
  await (mockServices ? simulatePut : put)(ticket, file);
  return {
    id: ticket.uploadId,
    fileName: file.name,
    contentType: file.contentType,
    sizeBytes: file.sizeBytes,
  };
}

async function put(ticket: UploadTicket, file: PickedFile) {
  try {
    const result = await new File(file.uri).upload(ticket.uploadUrl, {
      httpMethod: ticket.method,
      headers: ticket.headers,
    });
    if (result.status < 200 || result.status >= 300) throw uploadFailed();
  } catch (error) {
    throw error instanceof ApiError ? error : uploadFailed();
  }
}

/** Mock mode: a short wait; the Dev "uploads fail" switch or offline makes it fail. */
async function simulatePut(ticket: UploadTicket, file: PickedFile) {
  if (config.mockDelayMs > 0) await new Promise((r) => setTimeout(r, config.mockDelayMs * 2));
  const control = useMockControl.getState();
  if (control.uploadsFail || control.offline) throw uploadFailed();
  if (!(await mockServices!.receiveFile(ticket.uploadId, file.uri))) throw uploadFailed();
}

/** Mock mode: the pretend storage gives the picked file back (or a sample for seeded ones). */
async function mockSource(url: string) {
  const found = await mockServices!.openSignedUrl(url);
  if (!found) {
    throw new ApiError(403, { code: 'SIGNED_URL_EXPIRED', message: copy.files.cantOpen });
  }
  if (!found.uri.startsWith('mock://')) return found.uri;
  return sampleFileUri(
    found.contentType === 'application/pdf'
      ? 'sample.pdf'
      : found.contentType.startsWith('image/')
        ? 'page-1.jpg'
        : 'sample.zip',
  );
}

/**
 * Opens one file: a fresh link from the server, a private copy with the file's own name, then
 * the phone's share sheet (open, save to Files, send). The web build opens it in the browser.
 */
export async function openOrderFile(orderId: string, file: ServiceFile) {
  const access = await api.getServiceFileAccess(orderId, file.id);
  const source = mockServices ? await mockSource(access.url) : access.url;
  if (Platform.OS === 'web') {
    await Linking.openURL(source);
    return;
  }
  const dir = new Directory(Paths.cache, 'nexa-order-files');
  // Only the file being opened is kept on the phone.
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true, idempotent: true });
  const dest = new File(dir, access.fileName.replace(/[^\w. -]+/g, '_').slice(-100));
  if (mockServices) new File(source).copy(dest);
  else await File.downloadFileAsync(source, dest, { idempotent: true });
  await Sharing.shareAsync(dest.uri, {
    mimeType: access.contentType,
    dialogTitle: access.fileName,
  });
}

/** Forgets the copy of the last opened file (sign-out). */
export function clearOrderFiles() {
  try {
    const dir = new Directory(Paths.cache, 'nexa-order-files');
    if (dir.exists) dir.delete();
  } catch {
    // Nothing to clear.
  }
}

onSignOut(clearOrderFiles);
