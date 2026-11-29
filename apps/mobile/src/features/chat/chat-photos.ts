import { ApiError, EVIDENCE_MAX_BYTES, type UploadTicket } from '@nexa/api-contract';
import { File } from 'expo-file-system';

import type { PreparedImage } from '@/features/stores/images/prepare-image';
import { api, mockChat } from '@/lib/api/client';
import { useMockControl } from '@/mocks/mock-control';

import { copy } from './copy';

const failed = () => new ApiError(0, { code: 'UPLOAD_FAILED', message: copy.photos.uploadFailed });

/** One chat photo: pre-signed URL (the server checks type and size), then a straight PUT. */
export async function uploadChatPhoto(image: PreparedImage): Promise<string> {
  if (image.sizeBytes > EVIDENCE_MAX_BYTES) {
    throw new ApiError(400, { code: 'ATTACHMENT_TOO_LARGE', message: copy.photos.tooLarge });
  }
  const ticket = await api.requestChatUpload({
    contentType: image.contentType,
    sizeBytes: image.sizeBytes,
  });
  await (mockChat ? simulatePut : put)(ticket, image);
  return ticket.uploadId;
}

async function put(ticket: UploadTicket, image: PreparedImage) {
  try {
    const result = await new File(image.uri).upload(ticket.uploadUrl, {
      httpMethod: ticket.method,
      headers: ticket.headers,
    });
    if (result.status < 200 || result.status >= 300) throw failed();
  } catch (error) {
    throw error instanceof ApiError ? error : failed();
  }
}

/** Mock mode: fails with the Dev "uploads fail" switch or offline. */
async function simulatePut(ticket: UploadTicket, image: PreparedImage) {
  const control = useMockControl.getState();
  if (control.uploadsFail || control.offline) throw failed();
  if (!(await mockChat!.receiveUpload(ticket.uploadId, image.uri))) throw failed();
}
