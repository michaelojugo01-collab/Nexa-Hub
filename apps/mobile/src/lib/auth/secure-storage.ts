import type { Me, TokenPair } from '@nexa/api-contract';
import { randomUUID } from 'expo-crypto';

import { keychain } from './keychain';

/**
 * Everything session-related lives in the OS keychain/keystore via expo-secure-store.
 * Never AsyncStorage. Keys are namespaced `nexa.*`.
 */
const KEYS = {
  accessToken: 'nexa.auth.accessToken',
  accessTokenExpiresAt: 'nexa.auth.accessTokenExpiresAt',
  refreshToken: 'nexa.auth.refreshToken',
  user: 'nexa.auth.user',
  deviceId: 'nexa.device.id',
  localAvatarUri: 'nexa.profile.localAvatarUri',
  lockMode: 'nexa.lock.mode',
  lockPin: 'nexa.lock.pin',
  lockFailures: 'nexa.lock.failures',
  payoutReminderDismissed: 'nexa.seller.payoutReminderDismissed',
  checkoutMethod: 'nexa.checkout.lastMethod',
  openOrders: 'nexa.checkout.openOrders',
  hideAmounts: 'nexa.earnings.hideAmounts',
  firstSaleSeen: 'nexa.earnings.firstSaleSeen',
  pushDeviceId: 'nexa.notifications.deviceId',
  pushAsk: 'nexa.notifications.ask',
  linkTag: 'nexa.attribution.lastTag',
  savedTickets: 'nexa.tickets.ids',
  doorKey: 'nexa.tickets.doorKey',
} as const;

/** Secure storage allows letters, digits, `.`, `-` and `_` in a name. */
const ticketKey = (id: string) => `nexa.tickets.one.${id.replace(/[^\w.-]/g, '_')}`;

export type LockMode = 'off' | 'biometric' | 'pin';

export type StoredSession = TokenPair & { user: Me | null };

async function get(key: string) {
  try {
    return await keychain.get(key);
  } catch {
    return null;
  }
}

export const secureStorage = {
  async loadSession(): Promise<StoredSession | null> {
    const [accessToken, accessTokenExpiresAt, refreshToken, userJson] = await Promise.all([
      get(KEYS.accessToken),
      get(KEYS.accessTokenExpiresAt),
      get(KEYS.refreshToken),
      get(KEYS.user),
    ]);
    if (!refreshToken) return null;
    let user: Me | null = null;
    try {
      user = userJson ? (JSON.parse(userJson) as Me) : null;
    } catch {
      user = null;
    }
    return {
      accessToken: accessToken ?? '',
      accessTokenExpiresAt: accessTokenExpiresAt ?? new Date(0).toISOString(),
      refreshToken,
      user,
    };
  },

  async saveTokens(tokens: TokenPair) {
    await Promise.all([
      keychain.set(KEYS.accessToken, tokens.accessToken),
      keychain.set(KEYS.accessTokenExpiresAt, tokens.accessTokenExpiresAt),
      keychain.set(KEYS.refreshToken, tokens.refreshToken),
    ]);
  },

  /** Cached copy of /v1/me so a restart can show the app before the network answers. */
  async saveUser(user: Me) {
    await keychain.set(KEYS.user, JSON.stringify(user)).catch(() => undefined);
  },

  async clearSession() {
    await this.clearSavedTickets();
    await Promise.all(
      [
        KEYS.accessToken,
        KEYS.accessTokenExpiresAt,
        KEYS.refreshToken,
        KEYS.user,
        KEYS.localAvatarUri,
        KEYS.payoutReminderDismissed,
        KEYS.openOrders,
        KEYS.checkoutMethod,
        KEYS.firstSaleSeen,
        KEYS.pushDeviceId,
        KEYS.linkTag,
        KEYS.doorKey,
        // The lock belongs to the person who set it: the next one can't know the PIN.
        KEYS.lockMode,
        KEYS.lockPin,
        KEYS.lockFailures,
      ].map((k) => keychain.remove(k).catch(() => undefined)),
    );
  },

  /**
   * R15: tickets kept for a door without network. One entry each (the keychain keeps values
   * small) and a list of their ids, so signing out can remove every one.
   */
  async getSavedTicketIds(): Promise<string[]> {
    try {
      const ids: unknown = JSON.parse((await get(KEYS.savedTickets)) ?? '[]');
      return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  },
  async getSavedTicket(id: string): Promise<string | null> {
    return get(ticketKey(id));
  },
  async setSavedTicket(id: string, json: string) {
    // The list first: a ticket that isn't on it could never be removed.
    const ids = await this.getSavedTicketIds();
    if (!ids.includes(id)) await keychain.set(KEYS.savedTickets, JSON.stringify([...ids, id]));
    await keychain.set(ticketKey(id), json);
  },
  async removeSavedTicket(id: string) {
    const ids = await this.getSavedTicketIds();
    if (!ids.includes(id)) return;
    await keychain.remove(ticketKey(id));
    await keychain.set(KEYS.savedTickets, JSON.stringify(ids.filter((x) => x !== id)));
  },
  async clearSavedTickets() {
    for (const id of await this.getSavedTicketIds())
      await keychain.remove(ticketKey(id)).catch(() => undefined);
    await keychain.remove(KEYS.savedTickets).catch(() => undefined);
  },

  /** R15: the key to the guest lists kept for a door without network. Gone = lists unreadable. */
  getDoorKey: () => get(KEYS.doorKey),
  setDoorKey: (key: string) => keychain.set(KEYS.doorKey, key),

  /** Checkout (F6): the payment method chosen last time (a preference, not secret). */
  async getLastPaymentMethod() {
    return get(KEYS.checkoutMethod);
  },
  async setLastPaymentMethod(method: string) {
    await keychain.set(KEYS.checkoutMethod, method).catch(() => undefined);
  },

  /** Checkout (F6): ids of orders whose payment isn't settled yet (JSON). Ids only. */
  async getOpenOrders(): Promise<string | null> {
    return get(KEYS.openOrders);
  },
  async setOpenOrders(json: string) {
    await keychain.set(KEYS.openOrders, json).catch(() => undefined);
  },

  /** Earnings (F7): "Hide amounts" and the first-sale card already shown (preferences). */
  async getHideAmounts() {
    return (await get(KEYS.hideAmounts)) === '1';
  },
  async setHideAmounts(hidden: boolean) {
    await keychain.set(KEYS.hideAmounts, hidden ? '1' : '0').catch(() => undefined);
  },
  async getFirstSaleSeen() {
    return get(KEYS.firstSaleSeen);
  },
  async setFirstSaleSeen(transactionId: string) {
    await keychain.set(KEYS.firstSaleSeen, transactionId).catch(() => undefined);
  },

  /** Notifications (F9): this phone's registered push device (per account). */
  async getPushDeviceId() {
    return get(KEYS.pushDeviceId);
  },
  async setPushDeviceId(id: string | null) {
    await (id ? keychain.set(KEYS.pushDeviceId, id) : keychain.remove(KEYS.pushDeviceId)).catch(
      () => undefined,
    );
  },
  /** R6: the last tagged link click (clickId, tag, time). Survives restarts, not sign-out. */
  async getLinkTag() {
    return get(KEYS.linkTag);
  },
  async setLinkTag(json: string | null) {
    await (json ? keychain.set(KEYS.linkTag, json) : keychain.remove(KEYS.linkTag)).catch(
      () => undefined,
    );
  },

  /** When we last showed our own "turn on notifications" card (per install, JSON). */
  async getPushAsk() {
    return get(KEYS.pushAsk);
  },
  async setPushAsk(json: string) {
    await keychain.set(KEYS.pushAsk, json).catch(() => undefined);
  },

  /**
   * An ID per install, sent with verify/refresh so refresh tokens are device-bound. It must not be
   * guessable, so it comes from the phone's secure random source (audit S-09).
   */
  async getDeviceId() {
    const existing = await get(KEYS.deviceId);
    if (existing) return existing;
    const id = `dev_${randomUUID()}`;
    await keychain.set(KEYS.deviceId, id);
    return id;
  },

  /** App lock settings. The PIN is kept in the keychain/keystore, never in plain storage. */
  async getLock(): Promise<{ mode: LockMode; failures: number }> {
    const [mode, failures] = await Promise.all([get(KEYS.lockMode), get(KEYS.lockFailures)]);
    return {
      mode: mode === 'biometric' || mode === 'pin' ? mode : 'off',
      failures: Number(failures ?? 0) || 0,
    };
  },
  async setLock(mode: LockMode, pin?: string) {
    await keychain.set(KEYS.lockMode, mode);
    if (mode === 'pin' && pin) await keychain.set(KEYS.lockPin, pin);
    if (mode !== 'pin') await keychain.remove(KEYS.lockPin).catch(() => undefined);
    await keychain.set(KEYS.lockFailures, '0');
  },
  async checkPin(pin: string) {
    return (await get(KEYS.lockPin)) === pin;
  },
  async setLockFailures(count: number) {
    await keychain.set(KEYS.lockFailures, String(count));
  },

  /** Profile photo picked on this device (upload comes in a later module). */
  getLocalAvatarUri: () => get(KEYS.localAvatarUri),
  async setLocalAvatarUri(uri: string | null) {
    if (uri) await keychain.set(KEYS.localAvatarUri, uri);
    else await keychain.remove(KEYS.localAvatarUri).catch(() => undefined);
  },

  /** The seller closed the "Add your bank account" reminder on this device (F2). */
  async getPayoutReminderDismissed() {
    return (await get(KEYS.payoutReminderDismissed)) === 'true';
  },
  async setPayoutReminderDismissed() {
    await keychain.set(KEYS.payoutReminderDismissed, 'true').catch(() => undefined);
  },
};
