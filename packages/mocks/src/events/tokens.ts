import * as ed from '@noble/ed25519';

/**
 * The text inside a ticket's QR (docs/r15-spec.md, "Offline check-in"):
 *
 *   NX1.<ticket id>.<event id>.<version>.<Ed25519 signature, base64url>
 *
 * The signature covers everything before it. A door phone checks it with the event's PUBLIC key,
 * without network (Part B). `NX1` is the format number, so a later format can change (E12).
 *
 * PRETEND KEYS: the mock makes each event's pair from its ID so a reload gives the same one. The
 * real server makes a random pair per event and keeps the private half in its secret store.
 */
const FORMAT = 'NX1';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0x7f);

/** Phones have no Web Crypto: the app gives this its own SHA-512 (expo-crypto). */
export function setTicketHash(sha512: (bytes: Uint8Array) => Promise<Uint8Array>) {
  ed.hashes.sha512Async = async (bytes) => Uint8Array.from(await sha512(bytes));
}

function toBase64Url(bytes: Uint8Array) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const left = bytes.length - i;
    out += ALPHABET[(n >> 18) & 63]! + ALPHABET[(n >> 12) & 63]!;
    if (left > 1) out += ALPHABET[(n >> 6) & 63]!;
    if (left > 2) out += ALPHABET[n & 63]!;
  }
  return out;
}
function fromBase64Url(text: string) {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const c of text) {
    const n = ALPHABET.indexOf(c);
    if (n < 0) return null;
    value = (value << 6) | n;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 255);
      value &= (1 << bits) - 1;
    }
  }
  return Uint8Array.from(out);
}

const secrets = new Map<string, Promise<Uint8Array>>();
function secretOf(eventId: string) {
  let s = secrets.get(eventId);
  if (!s) {
    s = ed.hashes.sha512Async!(ascii(`pretend-event-key:${eventId}`)).then((h) => h.slice(0, 32));
    secrets.set(eventId, s);
  }
  return s;
}

export async function eventPublicKey(eventId: string) {
  return toBase64Url(await ed.getPublicKeyAsync(await secretOf(eventId)));
}

export async function signTicket(t: { id: string; eventId: string; version: number }) {
  const body = `${FORMAT}.${t.id}.${t.eventId}.${t.version}`;
  const signature = await ed.signAsync(ascii(body), await secretOf(t.eventId));
  return `${body}.${toBase64Url(signature)}`;
}

/** The event a code says it is for (not proof of anything), to tell "wrong event" from "fake". */
export const ticketEventOf = (token: string) => /^NX1\.[\w-]+\.([\w-]+)\./.exec(token)?.[1] ?? null;

/** What a door phone does first: null for anything that wasn't signed by this event. */
export async function readTicketToken(token: string, publicKey: string) {
  const m = /^(NX1\.([\w-]+)\.([\w-]+)\.(\d{1,6}))\.([\w-]{86})$/.exec(token);
  const key = fromBase64Url(publicKey);
  const signature = m && fromBase64Url(m[5]!);
  if (!m || !key || key.length !== 32 || !signature || signature.length !== 64) return null;
  const real = await ed.verifyAsync(signature, ascii(m[1]!), key).catch(() => false);
  return real ? { ticketId: m[2]!, eventId: m[3]!, version: Number(m[4]) } : null;
}
