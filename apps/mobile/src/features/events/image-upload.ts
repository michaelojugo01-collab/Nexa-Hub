import { ApiError, type EventImageCreate, type UploadTicket } from '@nexa/api-contract';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import { api, mockEvents } from '@/lib/api/client';
import { config } from '@/lib/config';
import { useMockControl } from '@/mocks/mock-control';

import { ownerCopy } from './owner-copy';

/** R15: event pictures. The server checks type and size; the app picks and PUTs the bytes. */
export type PickedImage = { uri: string; contentType: string; sizeBytes: number };

export async function pickEventImage(kind: EventImageCreate['kind']): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    // The cover is cropped to the shape it's shown in.
    allowsEditing: kind === 'cover',
    aspect: [4, 3],
    quality: 0.8,
  });
  const a = result.canceled ? undefined : result.assets[0];
  if (!a) return null;
  return {
    uri: a.uri,
    contentType: a.mimeType ?? 'image/jpeg',
    sizeBytes: Math.max(1, a.fileSize ?? 1),
  };
}

const uploadFailed = () =>
  new ApiError(0, { code: 'UPLOAD_FAILED', message: ownerCopy.editor.details.uploadFailed });

/** Asks for the URL, sends the file; a failed upload doesn't stay on the event. */
export async function addEventImage(
  eventId: string,
  kind: EventImageCreate['kind'],
  image: PickedImage,
) {
  const { upload } = await api.addEventImage(eventId, {
    kind,
    contentType: image.contentType,
    sizeBytes: image.sizeBytes,
  });
  try {
    await (mockEvents ? simulatePut : put)(upload, image);
  } catch (error) {
    await api.removeEventImage(eventId, upload.uploadId).catch(() => undefined);
    throw error instanceof ApiError ? error : uploadFailed();
  }
  return api.getMyEvent(eventId);
}

async function put(ticket: UploadTicket, file: { uri: string }) {
  const result = await new File(file.uri).upload(ticket.uploadUrl, {
    httpMethod: ticket.method,
    headers: ticket.headers,
  });
  if (result.status < 200 || result.status >= 300) throw uploadFailed();
}

/** Mock mode: a short wait; the Dev "uploads fail" switch or offline makes it fail. */
async function simulatePut(ticket: UploadTicket, file: { uri: string }) {
  if (config.mockDelayMs > 0) await new Promise((r) => setTimeout(r, config.mockDelayMs * 2));
  const control = useMockControl.getState();
  if (control.uploadsFail || control.offline) throw uploadFailed();
  if (!(await mockEvents!.receiveImage(ticket.uploadId, file.uri))) throw uploadFailed();
}
