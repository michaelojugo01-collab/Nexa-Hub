import { isApiError, type LibraryProgress, type ProgressUpdate } from '@nexa/api-contract';
import { onlineManager } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { create } from 'zustand';

import { api } from '@/lib/api/client';
import { logger } from '@/lib/logger';

import { patchLibraryItem } from './use-library';

/**
 * Reading and playback progress (POST /v1/library/{id}/progress).
 *
 * Every change is kept on the phone at once (a JSON file in the app's documents folder) and
 * sent 1.5 s after the reader stops moving. Offline, it stays queued and is sent when the
 * phone is back online (or on the next start). The newest change wins, on the server too, so
 * reading continues on another device. Holds only pages and positions: no URLs.
 */

export const PROGRESS_DEBOUNCE_MS = 1_500;

export type LocalProgress = LibraryProgress & { synced: boolean };

type ProgressState = {
  entries: Record<string, LocalProgress>;
  loaded: boolean;
};

export const useProgressStore = create<ProgressState>(() => ({ entries: {}, loaded: false }));

const progressFile = () => new File(Paths.document, 'nexa-library-progress-v1.json');

function save() {
  try {
    const f = progressFile();
    if (!f.exists) f.create();
    f.write(JSON.stringify(useProgressStore.getState().entries));
  } catch {
    logger.warn('Progress could not be saved on the phone');
  }
}

/** Loads the saved progress once (cheap to call again). */
export function loadProgress() {
  if (useProgressStore.getState().loaded) return;
  let entries: Record<string, LocalProgress> = {};
  try {
    const f = progressFile();
    if (f.exists) entries = JSON.parse(f.textSync() || '{}') as Record<string, LocalProgress>;
  } catch {
    entries = {};
  }
  useProgressStore.setState({ entries, loaded: true });
}

/** Tests and sign-out. */
export function clearProgress() {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  useProgressStore.setState({ entries: {}, loaded: true });
  try {
    const f = progressFile();
    if (f.exists) f.delete();
  } catch {
    // nothing saved
  }
}

/** The newest of the server's progress and this phone's. */
export function startingProgress(
  entitlementId: string,
  server: LibraryProgress | null | undefined,
): LibraryProgress | null {
  loadProgress();
  const local = useProgressStore.getState().entries[entitlementId];
  if (!local) return server ?? null;
  if (!server) return local;
  return Date.parse(local.updatedAt) >= Date.parse(server.updatedAt) ? local : server;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

async function send(entitlementId: string) {
  const entry = useProgressStore.getState().entries[entitlementId];
  if (!entry || entry.synced) return;
  const body: ProgressUpdate =
    entry.page != null
      ? {
          page: entry.page,
          pageCount: entry.pageCount ?? undefined,
          clientUpdatedAt: entry.updatedAt,
        }
      : {
          positionSec: entry.positionSec ?? 0,
          durationSec: entry.durationSec ?? undefined,
          clientUpdatedAt: entry.updatedAt,
        };
  try {
    const stored = await api.saveLibraryProgress(entitlementId, body);
    const current = useProgressStore.getState().entries[entitlementId];
    // Only mark synced if nothing newer was recorded while sending.
    if (current && current.updatedAt === entry.updatedAt) {
      useProgressStore.setState((s) => ({
        entries: { ...s.entries, [entitlementId]: { ...current, synced: true } },
      }));
      save();
    }
    patchLibraryItem(entitlementId, (item) => ({ ...item, progress: stored }));
  } catch (error) {
    if (isApiError(error) && !error.isRetryable) {
      // Refunded, expired, gone or invalid: nothing to sync any more.
      useProgressStore.setState((s) => {
        const entries = { ...s.entries };
        delete entries[entitlementId];
        return { entries };
      });
      save();
    }
    // Network problems: stays queued until the phone is back online.
  }
}

/** Records a page or position now, and sends it after a short pause. */
export function recordProgress(
  entitlementId: string,
  update: { page: number; pageCount: number } | { positionSec: number; durationSec: number },
) {
  loadProgress();
  const entry: LocalProgress = {
    page: 'page' in update ? update.page : null,
    pageCount: 'page' in update ? update.pageCount : null,
    positionSec: 'positionSec' in update ? update.positionSec : null,
    durationSec: 'positionSec' in update ? update.durationSec : null,
    updatedAt: new Date().toISOString(),
    synced: false,
  };
  useProgressStore.setState((s) => ({ entries: { ...s.entries, [entitlementId]: entry } }));
  save();
  patchLibraryItem(entitlementId, (item) => ({ ...item, progress: entry }));
  const old = timers.get(entitlementId);
  if (old) clearTimeout(old);
  timers.set(
    entitlementId,
    setTimeout(() => {
      timers.delete(entitlementId);
      if (onlineManager.isOnline()) void send(entitlementId);
    }, PROGRESS_DEBOUNCE_MS),
  );
}

/** Sends now instead of waiting (screen closing). */
export function flushProgressNow(entitlementId: string) {
  const t = timers.get(entitlementId);
  if (t) clearTimeout(t);
  timers.delete(entitlementId);
  if (onlineManager.isOnline()) void send(entitlementId);
}

/** Sends everything still queued. Called on start and when the phone comes back online. */
export async function syncQueuedProgress() {
  loadProgress();
  if (!onlineManager.isOnline()) return;
  const queued = Object.entries(useProgressStore.getState().entries)
    .filter(([id, e]) => !e.synced && !timers.has(id))
    .map(([id]) => id);
  await Promise.all(queued.map((id) => send(id)));
}

/** Starts syncing on reconnect. Returns the unsubscribe function. */
export function watchProgressSync() {
  void syncQueuedProgress();
  return onlineManager.subscribe((online) => {
    if (online) void syncQueuedProgress();
  });
}
