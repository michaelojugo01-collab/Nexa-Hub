/**
 * Linked accounts (the rule R8 wrote down: phone, device and bank-account matching). SERVER
 * SIDE ONLY: built here for R12 so that sales between linked accounts never count towards a
 * level, and written so that R8's self-referral block can use the same class.
 *
 * It answers "why are these two people linked?" with signal names, never with the numbers.
 */
export type LinkSignal = 'same_account' | 'shared_phone' | 'shared_device' | 'shared_bank';

export type LinkSources = {
  /** Every phone number of a user: sign-in and the store's WhatsApp number. */
  phones: (userId: string) => Promise<string[]>;
  devices: (userId: string) => Promise<string[]>;
  banks: (userId: string) => Promise<string[]>;
  /** Links known from fixtures or Dev settings. */
  known?: (a: string, b: string) => LinkSignal[];
  /** Dev: every mock login shares the test phone, so the app can leave devices out. */
  checkDevices?: () => boolean;
};

const shares = (a: string[], b: string[]) => a.some((x) => b.includes(x));

export class LinkedAccounts {
  constructor(private readonly sources: LinkSources) {}

  async signals(a: string, b: string): Promise<LinkSignal[]> {
    if (a === b) return ['same_account'];
    const s = this.sources;
    const out = new Set<LinkSignal>(s.known?.(a, b) ?? []);
    if (shares(await s.phones(a), await s.phones(b))) out.add('shared_phone');
    if (s.checkDevices?.() ?? true) {
      if (shares(await s.devices(a), await s.devices(b))) out.add('shared_device');
    }
    if (shares(await s.banks(a), await s.banks(b))) out.add('shared_bank');
    return [...out];
  }
}
