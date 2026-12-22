import type { EventBatch, EventBatchResult, TrackedEvent } from '@nexa/api-contract';
import { isApiError } from '@nexa/api-contract';
import { onlineManager } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';

import { onSignOut } from '@/lib/auth/sign-out';
import { jsonFile } from '@/lib/json-file';

/**
 * Behaviour events for seller analytics (F11, POST /v1/events). Events wait in a small JSON
 * file on the phone (so they survive a restart or a day offline), and go in batches of up to
 * 50: every 30 s, when 20 are waiting, when the app goes to the background and when the phone
 * is back online. Never personal data: ids, sources and a few scrubbed facts only. The
 * anonymous id is random per install (not the device id used for sign-in).
 */
export type QueuedEvent = Omit<TrackedEvent, 'at' | 'anonymousId' | 'platform' | 'sessionId'>;

export const BATCH_SIZE = 50;
export const MAX_QUEUED = 500;
const FLUSH_AT = 20;
const FLUSH_EVERY_MS = 30_000;

const queueFile = jsonFile<TrackedEvent[]>('nexa-events-queue-v1.json');
const idFile = jsonFile<{ id: string }>('nexa-analytics-id-v1.json');

let queue: TrackedEvent[] = queueFile.read() ?? [];
let sender: ((batch: EventBatch) => Promise<EventBatchResult>) | null = null;
const randomId = (prefix: string) =>
  `${prefix}_${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 6)}`;
const sessionId = randomId('ses');

/** The random per-install id the events use (never a user id); R6 link clicks reuse it. */
export function anonymousId() {
  const saved = idFile.read();
  if (saved?.id) return saved.id;
  const id = randomId('anon');
  idFile.write({ id });
  return id;
}

/** Digit runs (phone numbers, account numbers) and email-like text never leave the phone. */
export function scrub(value: string) {
  return value
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]')
    .replace(/\+?\d[\d\s-]{5,}\d/g, '[number]')
    .slice(0, 100);
}

function scrubProps(props: TrackedEvent['props']): TrackedEvent['props'] {
  if (!props) return undefined;
  return Object.fromEntries(
    Object.entries(props).map(([k, v]) => [k, typeof v === 'string' ? scrub(v) : v]),
  );
}

/** Wires the sender (the API client). Called once by lib/api/client.ts. */
export function configureEventQueue(send: (batch: EventBatch) => Promise<EventBatchResult>) {
  sender = send;
}

export function queuedEvents() {
  return queue;
}

export function enqueueEvent(e: QueuedEvent, at = new Date()) {
  queue.push({
    ...e,
    props: scrubProps(e.props),
    at: at.toISOString(),
    anonymousId: anonymousId(),
    sessionId,
    platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
  });
  if (queue.length > MAX_QUEUED) queue = queue.slice(queue.length - MAX_QUEUED);
  queueFile.write(queue);
  if (queue.length >= FLUSH_AT) void flushEvents();
}

/** Sends what is waiting, a batch at a time. Offline or failing: keeps it for later. */
export function flushEvents(): Promise<void> {
  // Already sending: wait for it, then send whatever arrived meanwhile.
  if (inflight) return inflight.then(() => (queue.length ? flushEvents() : undefined));
  if (!sender || queue.length === 0 || !onlineManager.isOnline()) return Promise.resolve();
  inflight = sendAll().finally(() => {
    inflight = null;
  });
  return inflight;
}

let inflight: Promise<void> | null = null;

async function sendAll() {
  while (queue.length && sender) {
    const batch = queue.slice(0, BATCH_SIZE);
    try {
      await sender({ events: batch });
    } catch (error) {
      // A batch the server refuses as invalid would never succeed: drop it. Anything else
      // (no network, 5xx, 429): keep it and try again later.
      if (!(isApiError(error) && error.status === 400)) return;
    }
    queue = queue.slice(batch.length);
    queueFile.write(queue);
  }
}

let started = false;

/** Starts the timers and listeners (app start). Safe to call twice. */
export function startEventQueue() {
  if (started) return () => {};
  started = true;
  const timer = setInterval(() => void flushEvents(), FLUSH_EVERY_MS);
  const online = onlineManager.subscribe((isOnline) => {
    if (isOnline) void flushEvents();
  });
  const app = AppState.addEventListener('change', (state) => {
    if (state !== 'active') void flushEvents();
  });
  void flushEvents();
  return () => {
    clearInterval(timer);
    online();
    app.remove();
    started = false;
  };
}

/** Signing out (and tests): start from an empty queue. */
export function resetEventQueue() {
  queue = [];
  inflight = null;
  queueFile.remove();
}

onSignOut(resetEventQueue);
