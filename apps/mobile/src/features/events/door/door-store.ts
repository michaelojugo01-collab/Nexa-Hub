import {
  ApiError,
  isApiError,
  type DoorPack,
  type DoorScan,
  type DoorSyncResult,
} from '@nexa/api-contract';
import { onlineManager } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import * as Device from 'expo-device';
import { create } from 'zustand';

import { api } from '@/lib/api/client';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { secureStorage } from '@/lib/auth/secure-storage';
import { onBeforeSignOut, onSignOut } from '@/lib/auth/sign-out';

import { doorCopy } from './copy';
import { doorFiles } from './door-files';
import { checkOffline, notOurs, otherEvent, type DoorResult } from './offline-check';
import { readCode } from './ticket-code';

/**
 * Check-in on one phone (R15). With network the server decides every scan. Without it (or when it
 * doesn't answer in time) the phone checks the ticket against the guest list it downloaded, lets
 * people in, and sends those scans later; the server then sorts out who was first.
 */
export type Door = {
  pack: DoorPack | null;
  /** By this phone's clock, so a wrong clock doesn't matter. */
  deleteAt: number;
  packAt: number;
  /** People this phone let in alone, not yet sent. On disk before the screen turns green. */
  waiting: DoorScan[];
  /** Tickets seen going in since the list was made. */
  seen: Record<string, { label: string; at: number }>;
  syncedAt: number | null;
  sending: boolean;
  /** Why the last send or download failed. */
  problem: string | null;
};
type ScansFile = Pick<Door, 'waiting' | 'seen' | 'syncedAt'>;
type PackFile = Pick<Door, 'pack' | 'packAt'>;

const EMPTY: Door = {
  pack: null,
  deleteAt: 0,
  packAt: 0,
  waiting: [],
  seen: {},
  syncedAt: null,
  sending: false,
  problem: null,
};
/** At a busy door nobody waits longer than this for an answer. */
const ANSWER_MS = 4000;
/** The server takes this many scans at once. */
const BATCH = 200;

type DoorState = { doors: Record<string, Door> };
export const useDoorStore = create<DoorState>(() => ({ doors: {} }));

const doorOf = (id: string) => useDoorStore.getState().doors[id] ?? EMPTY;
function patch(id: string, change: Partial<Door>) {
  useDoorStore.setState((s) => ({ doors: { ...s.doors, [id]: { ...doorOf(id), ...change } } }));
}
export const useDoor = (id: string): Door => useDoorStore((s) => s.doors[id]) ?? EMPTY;

/** Nigerian time, as on every other screen, whatever the phone is set to. */
export const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-NG', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Africa/Lagos',
  });

/** Transfers ended after this list was made: some names and codes in it may be old. */
export const isStale = (d: Door) => {
  if (!d.pack?.syncAgainAfter) return false;
  const made = Date.parse(d.pack.issuedAt);
  const from = Date.parse(d.pack.syncAgainAfter);
  return made < from && Date.now() - d.packAt + made >= from;
};

const loading = new Map<string, Promise<void>>();
/** Reads what this phone kept for an event, once. */
export function loadDoor(id: string): Promise<void> {
  let job = loading.get(id);
  if (!job) {
    job = (async () => {
      const [pack, scans] = await Promise.all([
        doorFiles.read<PackFile>(id, 'pack'),
        doorFiles.read<ScansFile>(id, 'scans'),
      ]);
      if (pack) patch(id, { ...pack.value, deleteAt: pack.deleteAt });
      if (scans) patch(id, scans.value);
    })();
    loading.set(id, job);
  }
  return job;
}

let writes: Promise<unknown> = Promise.resolve();
/** One write at a time, newest state last. */
function keepScans(id: string): Promise<boolean> {
  const job = writes.then(() => {
    const { deleteAt, waiting, seen, syncedAt } = doorOf(id);
    return deleteAt ? doorFiles.write(id, deleteAt, 'scans', { waiting, seen, syncedAt }) : false;
  });
  writes = job.catch(() => undefined);
  return job;
}

/** The server says this person doesn't check tickets here (any more): nothing of it stays. */
function forget(id: string) {
  doorFiles.remove(id);
  loading.delete(id);
  useDoorStore.setState((s) => {
    const { [id]: _gone, ...doors } = s.doors;
    return { doors };
  });
  void queryClient.invalidateQueries({ queryKey: queryKeys.doorEvents });
}
const refused = (error: unknown) => errorCode(error) === 'NOT_DOOR_STAFF';

/** Keeps a newer list. What this phone saw since the list was asked for stays. */
async function keepPack(id: string, pack: DoorPack, askedAt: number): Promise<boolean> {
  const now = Date.now();
  const deleteAt = now + Date.parse(pack.deleteAt) - Date.parse(pack.issuedAt);
  const d = doorOf(id);
  const open = new Set(d.waiting.map((s) => s.ticketId));
  const seen = Object.fromEntries(
    Object.entries(d.seen).filter(([ticket, s]) => open.has(ticket) || s.at >= askedAt),
  );
  patch(id, { pack, packAt: now, deleteAt, seen, problem: null });
  const kept = await doorFiles.write(id, deleteAt, 'pack', { pack, packAt: now });
  return (await keepScans(id)) && kept;
}

async function send(id: string, scans: DoorScan[], wantPack: boolean): Promise<DoorSyncResult> {
  const askedAt = Date.now();
  const res = await api.syncDoorScans(id, {
    deviceId: await secureStorage.getDeviceId(),
    deviceName: Device.modelName ?? 'A phone',
    sentAt: new Date().toISOString(),
    packIssuedAt: doorOf(id).pack?.issuedAt ?? null,
    wantPack,
    scans,
  });
  queryClient.setQueryData(queryKeys.doorStatus(id), res.status);
  if (res.pack) await keepPack(id, res.pack, askedAt);
  return res;
}

const sends = new Map<string, Promise<void>>();
/** Sends the scans this phone kept, and gets a fresh list when it has one. Never throws. */
export function sendWaiting(id: string): Promise<void> {
  const running = sends.get(id);
  if (running) return running;
  const job = (async () => {
    try {
      await loadDoor(id);
      if (!doorOf(id).waiting.length || !onlineManager.isOnline()) return;
      patch(id, { sending: true, problem: null });
      while (doorOf(id).waiting.length) {
        const d = doorOf(id);
        const batch = d.waiting.slice(0, BATCH);
        await send(id, batch, !!d.pack && batch.length === d.waiting.length);
        const sent = new Set(batch.map((s) => s.scanId));
        patch(id, {
          waiting: doorOf(id).waiting.filter((s) => !sent.has(s.scanId)),
          syncedAt: Date.now(),
        });
        await keepScans(id);
      }
    } catch (error) {
      if (refused(error)) return forget(id);
      // No network again: the strip already says so, and it goes by itself later.
      patch(id, { problem: isOfflineError(error) ? null : errorMessage(error) });
    } finally {
      if (doorOf(id).sending) patch(id, { sending: false });
      sends.delete(id);
    }
  })();
  sends.set(id, job);
  return job;
}

/** "Download for offline". False: the phone couldn't keep it. Throws what the server said. */
export async function downloadPack(id: string): Promise<boolean> {
  await loadDoor(id);
  await sendWaiting(id);
  const askedAt = Date.now();
  try {
    return await keepPack(id, await api.getDoorPack(id), askedAt);
  } catch (error) {
    if (refused(error)) forget(id);
    throw error;
  }
}

/** A person at the door: the QR's text, or a ticket picked by name. */
export type DoorInput = { text: string } | { ticketId: string };

class NoAnswer extends Error {}
const inTime = <T>(job: Promise<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new NoAnswer()), ANSWER_MS);
    job.then(resolve, reject).finally(() => clearTimeout(timer));
  });
/** The server can't be reached or is down. Anything else it says counts. */
const noAnswer = (error: unknown) =>
  error instanceof NoAnswer || isOfflineError(error) || (isApiError(error) && error.status >= 500);

/** One scan. Throws an ApiError when nobody can say (no network and no list, or refused). */
export async function checkTicket(id: string, input: DoorInput): Promise<DoorResult> {
  await loadDoor(id);
  const code = 'text' in input ? readCode(input.text) : null;
  // Nobody needs to be asked about these, with or without network.
  const offline = !onlineManager.isOnline();
  if ('text' in input && !code) return { ...notOurs(), offline };
  if (code && code.eventId !== id) return { ...otherEvent(), offline };
  const ticketId = code ? code.ticketId : (input as { ticketId: string }).ticketId;
  const listed = doorOf(id).pack?.tickets.find((t) => t.id === ticketId);
  const at = Date.now();
  const scan: DoorScan = {
    scanId: randomUUID(),
    ticketId,
    version: code?.version ?? listed?.version ?? null,
    token: 'text' in input ? input.text.trim() : null,
    method: code ? 'qr' : 'manual',
    letIn: false,
    at: new Date(at).toISOString(),
  };
  const remember = () =>
    patch(id, {
      seen: {
        ...doorOf(id).seen,
        [ticketId]: { label: doorCopy.result.here(clock(at)), at },
      },
    });

  if (onlineManager.isOnline()) {
    try {
      const answer = (await inTime(send(id, [scan], false))).results[0];
      if (answer) {
        patch(id, { syncedAt: Date.now() });
        if (answer.outcome === 'valid') {
          remember();
          // So the phone still knows if the network goes next. Nobody waits for it.
          void keepScans(id);
        }
        const { scanId: _scan, ticketId: _ticket, ...rest } = answer;
        return { ...rest, offline: false };
      }
    } catch (error) {
      if (refused(error)) forget(id);
      if (!noAnswer(error)) throw error;
    }
  }

  const { pack, seen } = doorOf(id);
  if (!pack) {
    throw new ApiError(0, { code: 'NETWORK_ERROR', message: doorCopy.scan.needList });
  }
  const labels = Object.fromEntries(Object.entries(seen).map(([k, s]) => [k, s.label]));
  const result = await checkOffline(pack, labels, code ? { code } : { ticketId });
  if (result.outcome === 'valid') {
    remember();
    // The same scan ID: if the server did get our first try, it counts once.
    patch(id, { waiting: [...doorOf(id).waiting, { ...scan, letIn: true }] });
    await keepScans(id);
  }
  return result;
}

/** On start and when the network is back: old lists go, kept scans are sent. */
export async function tidyDoors() {
  await Promise.all(doorFiles.sweep().map(sendWaiting));
}

onBeforeSignOut(tidyDoors);
onSignOut(() => {
  loading.clear();
  sends.clear();
  useDoorStore.setState({ doors: {} });
});
