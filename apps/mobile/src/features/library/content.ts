import { ApiError, LibraryErrorCode } from '@nexa/api-contract';
import { MOCK_FILES_ORIGIN, type SampleFile } from '@nexa/mocks';
import { Directory, File, Paths } from 'expo-file-system';

import { mockLibrary, mockMemberships } from '@/lib/api/client';
import { secureStorage } from '@/lib/auth/secure-storage';
import { config } from '@/lib/config';
import { sampleFileUri } from '@/mocks/content-files';
import { OTHER_DEVICE_ID, THROTTLED_4G, useMockControl } from '@/mocks/mock-control';

/**
 * Turning a signed URL into something the reader or a player can load.
 *
 * Real API: the URL itself; the CDN checks expiry and the device. Mock mode: the mock
 * "gateway" checks the signature, the expiry and the device, then serves a bundled sample.
 * Signed URLs are never written to disk, logged or kept beyond the access query.
 */

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The device the mock sees (Dev settings can pretend to be another one). */
export async function currentDeviceId() {
  return useMockControl.getState().actAsNewDevice ? OTHER_DEVICE_ID : secureStorage.getDeviceId();
}

/** Mock mode with "4G (throttled)": one round trip plus the bytes at 4 Mbps. */
export async function simulateTransfer(bytes: number) {
  if (!config.useMocks || !useMockControl.getState().throttle4g) return;
  let left = THROTTLED_4G.latencyMs + (bytes / THROTTLED_4G.bytesPerSec) * 1000;
  // In slices, so turning the throttle off ends a long simulated transfer at once.
  while (left > 0 && useMockControl.getState().throttle4g) {
    await wait(Math.min(250, left));
    left -= 250;
  }
}

export function isMockSignedUrl(url: string) {
  return !!mockLibrary && url.startsWith(MOCK_FILES_ORIGIN);
}

/**
 * The URI to hand to a player or image view. Throws ApiError (SIGNED_URL_EXPIRED,
 * SIGNED_URL_INVALID, ENTITLEMENT_REVOKED…) when the mock gateway refuses it.
 */
export async function resolveSignedUrl(url: string): Promise<string> {
  if (!mockLibrary || !isMockSignedUrl(url)) return url;
  // R3: a members' post file. The gateway also asks whether the viewer may STILL see the post.
  const postGateway = mockMemberships?.content;
  if (postGateway && url.startsWith(`${MOCK_FILES_ORIGIN}/p/`)) {
    const post = await postGateway.verifySignedUrl(url);
    if (!post.ok) throw new ApiError(post.status, { code: post.code, message: post.message });
    return sampleFileUri(post.file as SampleFile);
  }
  const result = await mockLibrary.verifySignedUrl(url, await currentDeviceId());
  if (!result.ok) {
    throw new ApiError(result.status, { code: result.code, message: result.message });
  }
  return sampleFileUri(result.file);
}

/** Whether a signed URL still works (mock gateway). Real API: decided by its expiry time. */
export async function isSignedUrlUsable(url: string, expiresAt: string | null) {
  if (isMockSignedUrl(url)) {
    try {
      await resolveSignedUrl(url);
      return true;
    } catch {
      return false;
    }
  }
  return !expiresAt || Date.parse(expiresAt) > Date.now();
}

/** Private folder for the copy the reader has open. Cleared when the reader closes. */
export function readerDir() {
  return new Directory(Paths.cache, 'nexa-reader');
}

/**
 * Fetches the file behind a signed URL into `dest` (inside the app's own storage).
 * `bytes` is the real file size, for the throttled-4G timing in mock mode.
 */
export async function fetchToFile(url: string, dest: File, bytes = 0): Promise<File> {
  const parent = new Directory(dest.uri.slice(0, dest.uri.lastIndexOf('/')));
  if (!parent.exists) parent.create({ intermediates: true, idempotent: true });
  if (isMockSignedUrl(url)) {
    const local = await resolveSignedUrl(url);
    await simulateTransfer(bytes);
    if (dest.exists) dest.delete();
    new File(local).copy(dest);
    return dest;
  }
  try {
    return await File.downloadFileAsync(url, dest, { idempotent: true });
  } catch {
    // The CDN refuses expired URLs; the caller asks for fresh access and tries once more.
    throw new ApiError(403, {
      code: LibraryErrorCode.SIGNED_URL_EXPIRED,
      message: 'This link has expired. Open the item again from your library.',
    });
  }
}
