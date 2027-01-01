import type { EventTicket } from '@nexa/api-contract';

import { secureStorage } from '@/lib/auth/secure-storage';

/**
 * Tickets on the phone, for a door without network (R15). Only what the ticket screen shows, in
 * the phone's secure storage: the QR text lets someone in, so it never goes to a plain file, a
 * log or analytics. Removed after the event (the server's `keepUntil`), when the server says the
 * ticket can't be used any more, and on sign-out (`clearSession`).
 */
export type SavedTicket = Pick<
  EventTicket,
  | 'id'
  | 'code'
  | 'token'
  | 'state'
  | 'stateLabel'
  | 'statusLine'
  | 'ticketTypeName'
  | 'seatLabel'
  | 'holderName'
  | 'doorsLabel'
  | 'checkIdNote'
  | 'keepUntil'
> & { title: string; whenLabel: string; place: string; kind: EventTicket['event']['kind'] };

/** What one ticket needs at the door, online or not. */
export function passOf(t: EventTicket): SavedTicket {
  return {
    id: t.id,
    code: t.code,
    token: t.token,
    state: t.state,
    stateLabel: t.stateLabel,
    statusLine: t.statusLine,
    ticketTypeName: t.ticketTypeName,
    seatLabel: t.seatLabel,
    holderName: t.holderName,
    doorsLabel: t.doorsLabel,
    checkIdNote: t.checkIdNote,
    keepUntil: t.keepUntil,
    title: t.event.title,
    whenLabel: t.event.whenLabel,
    place: t.venue ? `${t.venue.name}, ${t.venue.fullAddress}` : t.event.place.label,
    kind: t.event.kind,
  };
}

const over = (t: SavedTicket) => Date.parse(t.keepUntil) <= Date.now();

/** One write at a time, so two tickets saved together don't lose each other in the list. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

async function read(id: string): Promise<SavedTicket | null> {
  const json = await secureStorage.getSavedTicket(id);
  if (!json) return null;
  try {
    return JSON.parse(json) as SavedTicket;
  } catch {
    return null;
  }
}

/** Keeps the newest answer, or drops a ticket that no longer lets anyone in. */
export function keepTicket(ticket: EventTicket) {
  const pass = passOf(ticket);
  return inTurn(async () => {
    const usable = pass.state === 'active' && !over(pass);
    if (usable) await secureStorage.setSavedTicket(pass.id, JSON.stringify(pass));
    else await secureStorage.removeSavedTicket(pass.id);
  }).catch(() => undefined);
}

/** The server says this ticket isn't theirs any more. */
export const dropTicket = (id: string) =>
  inTurn(() => secureStorage.removeSavedTicket(id)).catch(() => undefined);

export async function savedTicket(id: string) {
  const t = await read(id);
  return t && !over(t) ? t : null;
}

/** Every ticket on this phone. Old ones are removed on the way. */
export function savedTickets(): Promise<SavedTicket[]> {
  return inTurn(async () => {
    const found: SavedTicket[] = [];
    for (const id of await secureStorage.getSavedTicketIds()) {
      const t = await read(id);
      if (t && !over(t)) found.push(t);
      else await secureStorage.removeSavedTicket(id);
    }
    return found;
  });
}
