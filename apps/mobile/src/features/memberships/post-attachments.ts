import { ApiError, type PostAttachmentKind, type UploadTicket } from '@nexa/api-contract';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import { api, mockMemberships } from '@/lib/api/client';
import { config } from '@/lib/config';
import { useMockControl } from '@/mocks/mock-control';

/**
 * R3 Part B: picking a post attachment and sending it. The server checks the kind, type and
 * size and says when the file is ready; the app only picks, asks for the pre-signed URL and
 * PUTs the bytes (like chat photos). Members view attachments in the app (R3-6).
 */
export type PickedAttachment = {
  uri: string;
  kind: PostAttachmentKind;
  fileName: string;
  contentType: string;
  sizeBytes: number;
};

export type PickAttachmentResult =
  { status: 'picked'; file: PickedAttachment } | { status: 'cancelled' };

const nameFrom = (uri: string, fallback: string) => uri.split('/').pop() || fallback;

/** A photo or a video from the library. */
export async function pickMedia(): Promise<PickAttachmentResult> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsEditing: false,
    quality: 0.8,
  });
  const a = result.canceled ? undefined : result.assets[0];
  if (!a) return { status: 'cancelled' };
  const video = a.type === 'video';
  return {
    status: 'picked',
    file: {
      uri: a.uri,
      kind: video ? 'video' : 'image',
      fileName: a.fileName ?? nameFrom(a.uri, video ? 'video.mp4' : 'photo.jpg'),
      contentType: a.mimeType ?? (video ? 'video/mp4' : 'image/jpeg'),
      sizeBytes: a.fileSize ?? 1,
    },
  };
}

/** A PDF, EPUB, ZIP or an audio file. */
export async function pickDocument(): Promise<PickAttachmentResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'application/epub+zip', 'application/zip', 'audio/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  const a = result.canceled ? undefined : result.assets?.[0];
  if (!a) return { status: 'cancelled' };
  const contentType = a.mimeType ?? 'application/pdf';
  return {
    status: 'picked',
    file: {
      uri: a.uri,
      kind: contentType.startsWith('audio/') ? 'audio' : 'file',
      fileName: a.name,
      contentType,
      sizeBytes: a.size ?? 1,
    },
  };
}

const uploadFailed = () =>
  new ApiError(0, {
    code: 'UPLOAD_FAILED',
    message: 'The upload didn’t finish. Check your connection and try again.',
  });

/** Ask for the URL (the server checks the file), PUT it, return the attachment id. */
export async function uploadPostAttachment(
  postId: string,
  file: PickedAttachment,
  onTicket?: (attachmentId: string) => void,
) {
  const ticket = await api.startPostAttachment(postId, {
    kind: file.kind,
    fileName: file.fileName,
    contentType: file.contentType,
    sizeBytes: Math.max(1, file.sizeBytes),
  });
  onTicket?.(ticket.attachment.id);
  if (mockMemberships?.content) await simulatePut(ticket.upload);
  else await put(ticket.upload, file);
  return ticket.attachment.id;
}

async function put(ticket: UploadTicket, file: PickedAttachment) {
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
async function simulatePut(ticket: UploadTicket) {
  if (config.mockDelayMs > 0) await new Promise((r) => setTimeout(r, config.mockDelayMs * 2));
  const control = useMockControl.getState();
  if (control.uploadsFail || control.offline) throw uploadFailed();
  if (!(await mockMemberships!.content!.receiveAttachment(ticket.uploadId))) throw uploadFailed();
}
