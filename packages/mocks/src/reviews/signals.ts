/**
 * Account-matching signals (R11, reusable by R8 referrals): the server blocks a review when the
 * buyer's account is linked to the store owner's. Three signals, any one is enough:
 * - the same phone number (normalised);
 * - a device id seen on both accounts (sign-ins and library devices);
 * - the same payout bank account (a fingerprint of bank code + number, never the number itself).
 *
 * The real server keeps these in its risk tables; the mock gets them from the other mocks plus
 * a small table for fixture devices. Nothing here is ever sent to the app.
 */

export type SignalSources = {
  phoneOf: (userId: string) => Promise<string | null>;
  devicesOf: (userId: string) => Promise<string[]>;
  bankFingerprintOf: (userId: string) => Promise<string | null>;
};

export type LinkSignal = 'same_phone' | 'shared_device' | 'same_bank_account';

/** Fixture devices: Ngozi once signed in on Adaeze's phone (the linked-account example). */
export const fixtureDevices: Record<string, string[]> = {
  usr_adaeze: ['dev_adaeze_pixel7'],
  usr_ngozi: ['dev_ngozi_tecno', 'dev_adaeze_pixel7'],
  usr_chidi: ['dev_chidi_iphone12'],
};

const digits = (phone: string) => phone.replace(/\D/g, '').replace(/^234/, '0');

/** Which signals link two accounts (empty = not linked). Same account is always linked. */
export async function linkSignals(
  a: string,
  b: string,
  sources: SignalSources,
): Promise<LinkSignal[]> {
  if (a === b) return ['same_phone'];
  const out: LinkSignal[] = [];
  const [pa, pb] = await Promise.all([sources.phoneOf(a), sources.phoneOf(b)]);
  if (pa && pb && digits(pa) === digits(pb)) out.push('same_phone');
  const [da, db] = await Promise.all([sources.devicesOf(a), sources.devicesOf(b)]);
  if (da.some((d) => db.includes(d))) out.push('shared_device');
  const [ba, bb] = await Promise.all([sources.bankFingerprintOf(a), sources.bankFingerprintOf(b)]);
  if (ba && bb && ba === bb) out.push('same_bank_account');
  return out;
}
