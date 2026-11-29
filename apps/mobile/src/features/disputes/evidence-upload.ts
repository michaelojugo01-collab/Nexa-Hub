import {
  ApiError,
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_LABEL,
  type UploadTicket,
} from '@nexa/api-contract';
import { File } from 'expo-file-system';

import { pickImage } from '@/features/stores/images/pick-image';
import { prepareImage, type PreparedImage } from '@/features/stores/images/prepare-image';
import { api, mockDisputes } from '@/lib/api/client';
import { config } from '@/lib/config';
import { useMockControl } from '@/mocks/mock-control';

import { copy } from './copy';

/** Evidence photos are shrunk on the phone like store images (no crop: the whole picture). */
const EVIDENCE_MAX_WIDTH = 1600;

export type PickedEvidence =
  | { status: 'picked'; image: PreparedImage }
  | { status: 'cancelled' }
  | { status: 'failed'; error: ApiError };

const typeNotAllowed = () =>
  new ApiError(400, { code: 'EVIDENCE_TYPE_NOT_ALLOWED', message: copy.evidence.unsupported });

/** Pick one photo and prepare it (JPEG, at most 1600 px wide). */
export async function pickEvidence(): Promise<PickedEvidence> {
  const picked = await pickImage();
  if (picked.status === 'cancelled') return { status: 'cancelled' };
  if (picked.status === 'unsupported') return { status: 'failed', error: typeNotAllowed() };
  const { width, height, uri } = picked.image;
  try {
    const image = await prepareImage(
      uri,
      { originX: 0, originY: 0, width, height },
      { width: EVIDENCE_MAX_WIDTH, height: Math.round((height / width) * EVIDENCE_MAX_WIDTH) },
    );
    return { status: 'picked', image };
  } catch {
    return { status: 'failed', error: typeNotAllowed() };
  }
}

const uploadFailed = () =>
  new ApiError(0, {
    code: 'UPLOAD_FAILED',
    message: 'The upload didn’t finish. Check your connection and try again.',
  });
const aborted = () => new ApiError(0, { code: 'UPLOAD_CANCELLED', message: 'Upload cancelled.' });

/**
 * 1. Ask for a pre-signed URL (POST /v1/evidence/uploads; the server checks type and size).
 * 2. PUT the file straight to storage. Returns the evidence id to attach.
 */
export async function uploadEvidence(
  image: PreparedImage,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
) {
  if (image.sizeBytes > EVIDENCE_MAX_BYTES) {
    // The server says the same; checked first so nobody waits for a refused upload.
    throw new ApiError(400, {
      code: 'EVIDENCE_TOO_LARGE',
      message: copy.evidence.tooLarge(EVIDENCE_MAX_LABEL),
    });
  }
  const ticket = await api.requestEvidenceUpload({
    contentType: image.contentType,
    sizeBytes: image.sizeBytes,
  });
  if (signal?.aborted) throw aborted();
  await (mockDisputes ? simulatePut : put)(ticket, image, onProgress, signal);
  onProgress?.(1);
  return ticket.uploadId;
}

async function put(
  ticket: UploadTicket,
  image: PreparedImage,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
) {
  try {
    const result = await new File(image.uri).upload(ticket.uploadUrl, {
      httpMethod: ticket.method,
      headers: ticket.headers,
      onProgress: ({ bytesSent, totalBytes }) =>
        onProgress?.(totalBytes > 0 ? bytesSent / totalBytes : 0),
      signal,
    });
    if (result.status < 200 || result.status >= 300) throw uploadFailed();
  } catch (error) {
    if (signal?.aborted) throw aborted();
    throw error instanceof ApiError ? error : uploadFailed();
  }
}

/** Mock mode: a short upload with progress; fails with the Dev "uploads fail" switch. */
async function simulatePut(
  ticket: UploadTicket,
  image: PreparedImage,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
) {
  const fails = useMockControl.getState().uploadsFail;
  const durationMs = config.mockDelayMs * 2;
  const steps = durationMs > 0 ? 10 : 0;
  for (let i = 1; i <= steps; i++) {
    await new Promise((resolve) => setTimeout(resolve, durationMs / steps));
    if (signal?.aborted) throw aborted();
    onProgress?.(i / steps);
  }
  if (fails || useMockControl.getState().offline) throw uploadFailed();
  if (!(await mockDisputes!.receiveEvidence(ticket.uploadId, image.uri))) throw uploadFailed();
}
