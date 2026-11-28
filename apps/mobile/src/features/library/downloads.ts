import { isApiError, type ContentKind, type LibraryItem } from '@nexa/api-contract';
import { Directory, File, Paths, type DownloadTask } from 'expo-file-system';
import { create } from 'zustand';

import { api } from '@/lib/api/client';
import { config } from '@/lib/config';
import { logger } from '@/lib/logger';
import { THROTTLED_4G, useMockControl } from '@/mocks/mock-control';

import { fetchToFile, isMockSignedUrl, resolveSignedUrl } from './content';
import { patchLibraryItem } from './use-library';

/**
 * Download manager for DOWNLOAD_LIMITED items (proposed POST /v1/library/{id}/downloads).
 *
 * - Files go only into the app's own documents folder (`library/<entitlement>/`), never the
 *   shared Downloads folder or the photo library. Other apps can't read them.
 * - Not encrypted on top of the OS (decision F5): iOS Data Protection and Android file-based
 *   encryption already protect the app's folder while the phone is locked.
 * - Each new download counts one of the item's downloads (server). Pause/resume continues the
 *   same download; after the signed URL expires (or a restart) the app asks for a fresh URL
 *   with the same downloadId, which the server does not count again.
 * - Deleting a downloaded file does NOT give the download back.
 * - The index (below) holds names, sizes and a snapshot of the item for offline use. Never a
 *   URL.
 */

export type DownloadStatus = 'downloading' | 'paused' | 'failed' | 'done';

export type DownloadEntry = {
  entitlementId: string;
  downloadId: string;
  status: DownloadStatus;
  bytesWritten: number;
  totalBytes: number;
  fileUri: string;
  fileName: string;
  error: string | null;
  savedAt: string;
  /** The server's watermark label from the last online open, for the offline overlay. */
  watermarkLabel?: string | null;
  /** What the offline library shows. */
  item: Pick<
    LibraryItem,
    | 'id'
    | 'status'
    | 'accessMode'
    | 'contentKind'
    | 'product'
    | 'purchasedAt'
    | 'expiresAt'
    | 'revokedAt'
    | 'fileName'
    | 'sizeBytes'
    | 'pageCount'
    | 'durationSec'
    | 'downloads'
    | 'progress'
    | 'report'
  >;
};

type DownloadState = {
  entries: Record<string, DownloadEntry>;
  loaded: boolean;
};

export const useDownloadStore = create<DownloadState>(() => ({ entries: {}, loaded: false }));

const indexFile = () => new File(Paths.document, 'nexa-downloads-v1.json');
export const downloadsRoot = () => new Directory(Paths.document, 'library');

function saveIndex() {
  try {
    const f = indexFile();
    if (!f.exists) f.create();
    f.write(JSON.stringify(useDownloadStore.getState().entries));
  } catch {
    logger.warn('Downloads list could not be saved');
  }
}

function set(id: string, patch: Partial<DownloadEntry> | null) {
  useDownloadStore.setState((s) => {
    const entries = { ...s.entries };
    if (patch === null) delete entries[id];
    else entries[id] = { ...entries[id]!, ...patch };
    return { entries };
  });
  saveIndex();
}

/**
 * Loads the index once. Downloads that were running when the app closed come back as paused
 * (resume asks for a fresh URL, uncounted). Entries whose file is gone are dropped.
 */
export function loadDownloads() {
  if (useDownloadStore.getState().loaded) return;
  let entries: Record<string, DownloadEntry> = {};
  try {
    const f = indexFile();
    if (f.exists) entries = JSON.parse(f.textSync() || '{}') as Record<string, DownloadEntry>;
  } catch {
    entries = {};
  }
  for (const [id, e] of Object.entries(entries)) {
    if (e.status === 'downloading') entries[id] = { ...e, status: 'paused' };
    if (e.status === 'done' && !new File(e.fileUri).exists) delete entries[id];
  }
  useDownloadStore.setState({ entries, loaded: true });
}

export function downloadOf(entitlementId: string): DownloadEntry | undefined {
  loadDownloads();
  return useDownloadStore.getState().entries[entitlementId];
}

/** The finished file on this phone, if any. */
export function downloadedFile(entitlementId: string): File | null {
  const e = downloadOf(entitlementId);
  if (e?.status !== 'done') return null;
  const f = new File(e.fileUri);
  return f.exists ? f : null;
}

export function useDownload(entitlementId: string) {
  return useDownloadStore((s) => s.entries[entitlementId]);
}

function safeName(name: string) {
  return name.replace(/[^\w.-]+/g, '_').slice(-80) || 'file';
}

function snapshot(item: LibraryItem): DownloadEntry['item'] {
  const {
    id,
    status,
    accessMode,
    contentKind,
    product,
    purchasedAt,
    expiresAt,
    revokedAt,
    fileName,
    sizeBytes,
    pageCount,
    durationSec,
    downloads,
    progress,
    report,
  } = item;
  return {
    id,
    status,
    accessMode,
    contentKind,
    product,
    purchasedAt,
    expiresAt,
    revokedAt,
    fileName,
    sizeBytes,
    pageCount,
    durationSec,
    downloads,
    progress,
    report,
  };
}

// ── Running transfers (in memory only) ─────────────────────────────────────

type Running = {
  /** Real transfers. */
  task?: DownloadTask;
  /** Mock transfers: simulated progress, then the sample is copied. */
  cancelled?: boolean;
  paused?: boolean;
  url: string;
};
const running = new Map<string, Running>();

/** Mock mode: simulated transfer speed (throttled 4G, else about 8× the mock delay per file). */
function mockBytesPerTick(total: number) {
  const seconds = Math.max(0.5, (config.mockDelayMs * 8) / 1000);
  const perSec = useMockControl.getState().throttle4g
    ? THROTTLED_4G.bytesPerSec
    : Math.max(1, total / seconds);
  return perSec / 4;
}

async function runMock(id: string, run: Running) {
  const entry = useDownloadStore.getState().entries[id]!;
  await resolveSignedUrl(run.url); // the gateway checks expiry and device now
  let written = entry.bytesWritten;
  while (written < entry.totalBytes) {
    await new Promise((r) => setTimeout(r, 250));
    if (run.cancelled || run.paused) return;
    written = Math.min(entry.totalBytes, written + mockBytesPerTick(entry.totalBytes));
    set(id, { bytesWritten: written });
  }
  await fetchToFile(run.url, new File(entry.fileUri));
}

async function runReal(id: string, run: Running) {
  const entry = useDownloadStore.getState().entries[id]!;
  const dest = new File(entry.fileUri);
  run.task = File.createDownloadTask(run.url, dest, {
    onProgress: ({ bytesWritten, totalBytes }) =>
      set(id, {
        bytesWritten,
        totalBytes: totalBytes > 0 ? totalBytes : entry.totalBytes,
      }),
  });
  const result = await run.task.downloadAsync();
  if (!result) run.paused = true;
}

async function drive(id: string, run: Running) {
  running.set(id, run);
  set(id, { status: 'downloading', error: null });
  try {
    if (isMockSignedUrl(run.url)) await runMock(id, run);
    else await runReal(id, run);
    if (run.cancelled) return;
    if (run.paused) {
      set(id, { status: 'paused' });
      return;
    }
    const e = useDownloadStore.getState().entries[id]!;
    set(id, { status: 'done', bytesWritten: e.totalBytes, savedAt: new Date().toISOString() });
    running.delete(id);
  } catch (error) {
    if (run.cancelled) return;
    running.delete(id);
    set(id, {
      status: 'failed',
      error: isApiError(error) ? error.message : 'The download stopped. Try again.',
    });
  }
}

/**
 * Starts a download (counts one of the item's downloads). Throws ApiError for
 * DOWNLOAD_LIMIT_REACHED, DEVICE_LIMIT_REACHED, NOT_DOWNLOADABLE, revoked or expired.
 */
export async function startDownload(item: LibraryItem) {
  loadDownloads();
  const ticket = await api.requestLibraryDownload(item.id);
  patchLibraryItem(item.id, (i) => ({ ...i, downloads: ticket.downloads }));
  const dir = new Directory(downloadsRoot(), item.id);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, safeName(ticket.fileName));
  useDownloadStore.setState((s) => ({
    entries: {
      ...s.entries,
      [item.id]: {
        entitlementId: item.id,
        downloadId: ticket.downloadId,
        status: 'downloading',
        bytesWritten: 0,
        totalBytes: ticket.sizeBytes,
        fileUri: file.uri,
        fileName: ticket.fileName,
        error: null,
        savedAt: new Date().toISOString(),
        item: snapshot({ ...item, downloads: ticket.downloads }),
      },
    },
  }));
  saveIndex();
  void drive(item.id, { url: ticket.url });
}

export function pauseDownload(entitlementId: string) {
  const run = running.get(entitlementId);
  if (!run) return;
  run.paused = true;
  run.task?.pause();
  set(entitlementId, { status: 'paused' });
}

/** Resumes where it stopped; with a fresh URL (not counted again) if needed. */
export async function resumeDownload(entitlementId: string) {
  const entry = downloadOf(entitlementId);
  if (!entry || entry.status === 'done') return;
  const run = running.get(entitlementId);
  if (run?.task && run.task.state === 'paused' && !isMockSignedUrl(run.url)) {
    run.paused = false;
    set(entitlementId, { status: 'downloading' });
    try {
      const result = await run.task.resumeAsync();
      if (result) {
        set(entitlementId, { status: 'done', bytesWritten: entry.totalBytes });
        running.delete(entitlementId);
        return;
      }
      if (!run.cancelled) set(entitlementId, { status: 'paused' });
      return;
    } catch {
      // The URL probably expired: fall through to a fresh one.
    }
  }
  running.delete(entitlementId);
  try {
    const ticket = await api.requestLibraryDownload(entitlementId, {
      downloadId: entry.downloadId,
    });
    patchLibraryItem(entitlementId, (i) => ({ ...i, downloads: ticket.downloads }));
    // Real transfers restart from the beginning with the new URL; mock ones continue.
    if (!isMockSignedUrl(ticket.url)) set(entitlementId, { bytesWritten: 0 });
    set(entitlementId, { downloadId: ticket.downloadId });
    void drive(entitlementId, { url: ticket.url });
  } catch (error) {
    set(entitlementId, {
      status: 'failed',
      error: isApiError(error) ? error.message : 'Couldn’t resume. Try again.',
    });
    throw error;
  }
}

/** Stops and deletes the partial file. The download already counted on the server. */
export function cancelDownload(entitlementId: string) {
  const run = running.get(entitlementId);
  if (run) {
    run.cancelled = true;
    run.task?.cancel();
  }
  running.delete(entitlementId);
  deleteDownload(entitlementId);
}

/** Deletes the file from this phone. Does not give the download back. */
export function deleteDownload(entitlementId: string) {
  const entry = downloadOf(entitlementId);
  if (entry) {
    try {
      const f = new File(entry.fileUri);
      if (f.exists) f.delete();
    } catch {
      // already gone
    }
  }
  set(entitlementId, null);
}

/** Refunded or expired items lose their file on this phone. */
export function purgeBlockedDownloads(items: Pick<LibraryItem, 'id' | 'status'>[]) {
  loadDownloads();
  for (const item of items) {
    if (item.status !== 'active' && useDownloadStore.getState().entries[item.id]) {
      deleteDownload(item.id);
    }
  }
}

/** Remembers the watermark label for opening offline (a name, not a URL). */
export function rememberWatermark(entitlementId: string, label: string | null) {
  const e = useDownloadStore.getState().entries[entitlementId];
  if (e && e.watermarkLabel !== label) set(entitlementId, { watermarkLabel: label });
}

/** Keeps the offline snapshot current (progress, downloads left). */
export function refreshDownloadSnapshot(item: LibraryItem) {
  if (useDownloadStore.getState().entries[item.id]) set(item.id, { item: snapshot(item) });
}

/** Downloaded items for the offline library, newest purchase first. */
export function downloadedItems(): DownloadEntry['item'][] {
  loadDownloads();
  return Object.values(useDownloadStore.getState().entries)
    .filter((e) => e.status === 'done')
    .map((e) => e.item)
    .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt));
}

export function totalDownloadedBytes() {
  return Object.values(useDownloadStore.getState().entries)
    .filter((e) => e.status === 'done')
    .reduce((sum, e) => sum + e.totalBytes, 0);
}

/** Tests and sign-out: forget everything and delete the files. */
export function clearDownloads() {
  for (const run of running.values()) {
    run.cancelled = true;
    run.task?.cancel();
  }
  running.clear();
  for (const e of Object.values(useDownloadStore.getState().entries)) {
    try {
      const f = new File(e.fileUri);
      if (f.exists) f.delete();
    } catch {
      // ignore
    }
  }
  useDownloadStore.setState({ entries: {}, loaded: true });
  try {
    const f = indexFile();
    if (f.exists) f.delete();
  } catch {
    // ignore
  }
}

export const viewableKinds: ContentKind[] = ['pdf', 'video', 'audio', 'image'];
