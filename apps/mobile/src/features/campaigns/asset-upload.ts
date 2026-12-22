import { ApiError, type UploadTicket } from '@nexa/api-contract';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import { api, mockCampaigns } from '@/lib/api/client';
import { config } from '@/lib/config';
import { useMockControl } from '@/mocks/mock-control';

import { ownerCopy } from './owner-copy';

/** R14: a video for clippers. The server checks type and size; the app picks and PUTs the bytes. */
export type PickedVideo = { uri: string; title: string; contentType: string; sizeBytes: number };

export async function pickVideo(): Promise<PickedVideo | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    allowsEditing: false,
  });
  const a = result.canceled ? undefined : result.assets[0];
  if (!a) return null;
  return {
    uri: a.uri,
    title: a.fileName ?? a.uri.split('/').pop() ?? 'Video',
    contentType: a.mimeType ?? 'video/mp4',
    sizeBytes: Math.max(1, a.fileSize ?? 1),
  };
}

const uploadFailed = () =>
  new ApiError(0, { code: 'UPLOAD_FAILED', message: ownerCopy.editor.assets.failed });

/** Asks for the URL, sends the file; a failed upload doesn't stay on the campaign. */
export async function addVideo(campaignId: string, video: PickedVideo) {
  const { asset, upload } = await api.addCampaignAsset(campaignId, {
    kind: 'video',
    title: video.title,
    contentType: video.contentType,
    sizeBytes: video.sizeBytes,
  });
  if (!upload) return;
  try {
    await (mockCampaigns ? simulatePut : put)(upload, video);
  } catch (error) {
    await api.removeCampaignAsset(campaignId, asset.id).catch(() => undefined);
    throw error instanceof ApiError ? error : uploadFailed();
  }
}

async function put(ticket: UploadTicket, video: PickedVideo) {
  const result = await new File(video.uri).upload(ticket.uploadUrl, {
    httpMethod: ticket.method,
    headers: ticket.headers,
  });
  if (result.status < 200 || result.status >= 300) throw uploadFailed();
}

/** Mock mode: a short wait; the Dev "uploads fail" switch or offline makes it fail. */
async function simulatePut(ticket: UploadTicket, video: PickedVideo) {
  if (config.mockDelayMs > 0) await new Promise((r) => setTimeout(r, config.mockDelayMs * 2));
  const control = useMockControl.getState();
  if (control.uploadsFail || control.offline) throw uploadFailed();
  if (!(await mockCampaigns!.receiveAsset(ticket.uploadId, video.uri))) throw uploadFailed();
}
