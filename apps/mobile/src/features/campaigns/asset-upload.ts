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

export type PickedImage = { uri: string; contentType: string; sizeBytes: number };

/** The insights screenshot (Part B), as it is: Nexa has to be able to read the numbers. */
export async function pickImage(): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
  });
  const a = result.canceled ? undefined : result.assets[0];
  if (!a) return null;
  return {
    uri: a.uri,
    contentType: a.mimeType ?? 'image/jpeg',
    sizeBytes: Math.max(1, a.fileSize ?? 1),
  };
}

/** Asks for the URL, sends the screenshot. Until it arrives, the server still asks for one. */
export async function addInsights(submissionId: string, image: PickedImage) {
  const { upload } = await api.addSubmissionInsights(submissionId, {
    contentType: image.contentType,
    sizeBytes: image.sizeBytes,
  });
  try {
    await (mockCampaigns ? simulatePut : put)(upload, image);
  } catch (error) {
    throw error instanceof ApiError ? error : uploadFailed();
  }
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
  if (!(await mockCampaigns!.receiveAsset(ticket.uploadId, file.uri))) throw uploadFailed();
}
