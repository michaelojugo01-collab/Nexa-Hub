import type { DoorPack, DoorScanResult } from '@nexa/api-contract';

import { doorCopy } from './copy';
import { isSigned, type TicketCode } from './ticket-code';

/** What the door shows after a scan. `offline`: this phone decided, without the server. */
export type DoorResult = Omit<DoorScanResult, 'scanId' | 'ticketId'> & { offline: boolean };

/** Tickets this phone saw go in since its list was made: ticket → "19:05, on this phone". */
export type Seen = Record<string, string>;

const words = doorCopy.result;
const say = (
  outcome: DoorResult['outcome'],
  message: string,
  who?: Pick<DoorResult, 'name' | 'tier' | 'seat'>,
): DoorResult => ({
  outcome,
  title: words[outcome],
  message,
  name: who?.name ?? null,
  tier: who?.tier ?? null,
  seat: who?.seat ?? null,
  offline: true,
});

/** A code that can't be one of ours needs no network and no list. */
export const notOurs = () => say('invalid', words.invalidBody);
export const otherEvent = () => say('wrong_event', words.wrongEventBody);

/**
 * One ticket at the door without network: is it signed, is it the newest version, was it used.
 * A ticket bought or sent on after the download has a real signature and no name here: it passes.
 */
export async function checkOffline(
  pack: DoorPack,
  seen: Seen,
  scan: { code: TicketCode } | { ticketId: string },
): Promise<DoorResult> {
  const code = 'code' in scan ? scan.code : null;
  const id = code ? code.ticketId : (scan as { ticketId: string }).ticketId;
  if (code && code.eventId !== pack.eventId) return otherEvent();
  if (code && !(await isSigned(code, pack.publicKey))) return notOurs();
  const t = pack.tickets.find((x) => x.id === id);
  if (seen[id]) return say('already_used', seen[id], t);
  if (!t) return code ? say('valid', words.newTicket) : notOurs();
  if (code && code.version < t.version) return say('revoked', words.oldCode);
  if (t.state === 'used')
    return say('already_used', t.usedLabel ? words.usedAt(t.usedLabel) : words.used, t);
  // Sent to someone else after this list was made: the code is newer, so the name here is old.
  if (code && code.version > t.version)
    return say('valid', words.newName, { name: null, tier: t.tier, seat: t.seat });
  if (t.state === 'stopped')
    return say('revoked', t.note ? words.stoppedFor(t.note) : words.stopped, t);
  return say('valid', words.validBody, t);
}
