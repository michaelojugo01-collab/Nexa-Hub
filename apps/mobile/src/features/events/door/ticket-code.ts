import * as ed from '@noble/ed25519';
import { CryptoDigestAlgorithm, digest } from 'expo-crypto';

/**
 * Reads the text in a ticket's QR: `NX1.<ticket>.<event>.<version>.<signature>` (docs/r15-spec.md).
 * Only the server can sign; a phone checks with the event's public key, without network.
 */
ed.hashes.sha512Async = async (bytes) =>
  new Uint8Array(await digest(CryptoDigestAlgorithm.SHA512, Uint8Array.from(bytes)));

export type TicketCode = {
  ticketId: string;
  eventId: string;
  version: number;
  signed: string;
  signature: string;
};

/** What a code says about itself (proof of nothing yet), or null for any other QR. */
export function readCode(text: string): TicketCode | null {
  const m = /^(NX1\.([\w-]+)\.([\w-]+)\.(\d{1,6}))\.([\w-]{86})$/.exec(text.trim());
  return m
    ? { signed: m[1]!, ticketId: m[2]!, eventId: m[3]!, version: Number(m[4]), signature: m[5]! }
    : null;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function bytesOf(base64url: string) {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const c of base64url) {
    value = (value << 6) | ALPHABET.indexOf(c);
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    out.push((value >> bits) & 255);
    value &= (1 << bits) - 1;
  }
  return Uint8Array.from(out);
}

/** True only when this event's own key signed it. */
export async function isSigned(code: TicketCode, publicKey: string): Promise<boolean> {
  try {
    const text = Uint8Array.from(code.signed, (c) => c.charCodeAt(0));
    return await ed.verifyAsync(bytesOf(code.signature), text, bytesOf(publicKey));
  } catch {
    return false;
  }
}
