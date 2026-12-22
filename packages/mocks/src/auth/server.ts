import type {
  ApiErrorBody,
  AuthSession,
  StepUpGrant,
  DataExport,
  DeletionBlocker,
  Me,
  MeUpdate,
  OtpChallenge,
  OtpChannel,
  TokenPair,
  UsernameAvailability,
} from '@nexa/api-contract';

import {
  categories,
  fixtureUsers,
  MOCK_OTP_CODE,
  reservedUsernames,
  takenUsernames,
  profileFixtures,
} from '../fixtures';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';

/**
 * A small in-memory fake of the auth/me backend that follows the spec's rules (F1):
 * 6-digit codes, 5-minute expiry, 60-second resend, 5 attempts then locked, 15-minute access
 * tokens, single-use rotating refresh tokens bound to a device, reuse detection.
 */

export const OTP_TTL_MS = 5 * 60_000;
export const OTP_RESEND_MS = 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const DELETION_GRACE_DAYS = 30;
/** F13 (mock): an export is ready ~5 s after the request; its link works for 15 minutes. */
export const DATA_EXPORT_READY_MS = 5_000;
export const DATA_EXPORT_LINK_TTL_MS = 15 * 60_000;
export const MOCK_EXPORT_ORIGIN = 'https://exports.mock.nexahub.app';

export type MockResult<T = unknown> = { status: number; body: T | ApiErrorBody | null };

type Challenge = {
  id: string;
  destination: string;
  kind: 'phone' | 'email';
  channel: OtpChannel;
  expiresAt: number;
  resendAvailableAt: number;
  attempts: number;
  /** Step-up (F7): the signed-in user this code confirms a security action for. */
  stepUpUserId?: string;
};

type UserRecord = Me & { deactivatedAt: string | null; deletesAt: string | null };

type RefreshRecord = { userId: string; deviceId: string; used: boolean };

type Db = {
  users: Record<string, UserRecord>;
  refreshTokens: Record<string, RefreshRecord>;
  exports: Record<string, DataExport>;
  seq: number;
};

export type MockServerOptions = {
  persistence: MockPersistence;
  accessTokenTtlSec: number;
  now?: () => number;
  /** Injected so tests can pick ids; default uses Math.random (not security-sensitive: mock). */
  random?: () => string;
  /** More returning users (the R8 demo people, app and mock server only). */
  extraUsers?: Me[];
};

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

const PHONE = /^\+234[789][01]\d{8}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME = /^[a-z][a-z0-9_]{2,19}$/;

/** Step-up tokens last 5 minutes and work once (F7, proposed). */
export const STEP_UP_TTL_MS = 5 * 60_000;

export function maskPhone(e164: string) {
  const m = /^\+234(\d{3})\d{3}(\d{4})$/.exec(e164);
  return m ? `+234 ${m[1]} *** ${m[2]}` : e164;
}

export function maskEmail(email: string) {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
}

function freshDb(extraUsers: Me[] = []): Db {
  const users: Record<string, UserRecord> = {};
  for (const u of [...fixtureUsers, ...extraUsers]) {
    users[u.id] = { ...u, deactivatedAt: null, deletesAt: null };
  }
  return { users, refreshTokens: {}, exports: {}, seq: 1 };
}

function publicUser(u: UserRecord): Me {
  const { deactivatedAt: _a, deletesAt, ...me } = u;
  // F13: during the deletion waiting period the app shows a banner with Cancel deletion.
  return deletesAt ? { ...me, deletesAt } : me;
}

export class MockAuthServer {
  private db: Db;
  private challenges = new Map<string, Challenge>();
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  private readonly random: () => string;

  constructor(private readonly options: MockServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.random = options.random ?? (() => Math.random().toString(36).slice(2, 12));
    this.db = this.base();
  }

  private base() {
    return freshDb(this.options.extraUsers);
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (!json) return;
        const saved = JSON.parse(json) as Db;
        this.db = { ...this.base(), ...saved, users: { ...this.base().users, ...saved.users } };
      })
      .catch(() => {
        this.db = this.base();
      });
    return this.loaded;
  }

  private async persist() {
    // Keep the payload small (some iOS versions reject keychain values over ~2KB):
    // only users that differ from the fixtures, and only unused refresh tokens.
    const fixtures = this.base().users;
    const users = Object.fromEntries(
      Object.entries(this.db.users).filter(
        ([id, u]) => JSON.stringify(u) !== JSON.stringify(fixtures[id]),
      ),
    );
    const refreshTokens = Object.fromEntries(
      Object.entries(this.db.refreshTokens)
        .filter(([, r]) => !r.used)
        .slice(-4),
    );
    const exportsByUser = this.db.exports;
    await this.options.persistence
      .save(JSON.stringify({ users, refreshTokens, exports: exportsByUser, seq: this.db.seq }))
      .catch(() => logger.warn('Mock DB could not be saved'));
  }

  private resetListeners: (() => Promise<void>)[] = [];

  private signInListeners: ((userId: string, deviceId: string) => Promise<void> | void)[] = [];

  /** F9: a returning user signed in on a phone they never used before (security alert). */
  onNewDeviceSignIn(listener: (userId: string, deviceId: string) => Promise<void> | void) {
    this.signInListeners.push(listener);
  }

  private anySignInListeners: ((userId: string, deviceId: string) => Promise<void> | void)[] = [];

  /** R8: every sign-in (new or returning), for the referral mock's same-device check. */
  onSignIn(listener: (userId: string, deviceId: string) => Promise<void> | void) {
    this.anySignInListeners.push(listener);
  }

  /** Other mock services (stores) reset with the auth server. */
  onReset(listener: () => Promise<void>) {
    this.resetListeners.push(listener);
  }

  async reset() {
    this.db = this.base();
    this.challenges.clear();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
    await Promise.all(this.resetListeners.map((l) => l()));
  }

  /** For other mock services: the signed-in user record (mutable), or the 401 to send. */
  resolveUser(authorization: string | undefined) {
    return this.authenticate(authorization);
  }

  /** For device-bound services (F5): the device of the session behind an access token. */
  deviceOf(authorization: string | undefined): string | null {
    const parts = authorization?.replace(/^Bearer /, '').split('.') ?? [];
    return parts[4] || null;
  }

  private stepUps = new Map<string, { userId: string; expiresAt: number }>();

  /** For security actions (F7): true once per valid step-up token of this user. */
  consumeStepUp(userId: string, token: string | undefined) {
    const s = token ? this.stepUps.get(token) : undefined;
    if (!s || s.userId !== userId || s.expiresAt < this.now()) return false;
    this.stepUps.delete(token!);
    return true;
  }

  /** For other mock services (receipts): a user by id. */
  /** R12 (linked accounts): the devices a user has signed in on. Server side only. */
  async devicesOf(userId: string) {
    await this.ensureLoaded();
    return [
      ...new Set(
        Object.values(this.db.refreshTokens)
          .filter((r) => r.userId === userId)
          .map((r) => r.deviceId),
      ),
    ];
  }

  async findUserById(id: string): Promise<Me | undefined> {
    await this.ensureLoaded();
    const user = this.db.users[id];
    return user ? publicUser(user) : undefined;
  }

  /** For public profiles: an active user by username, or undefined. */
  async findUserByUsername(username: string): Promise<Me | undefined> {
    await this.ensureLoaded();
    const user = Object.values(this.db.users).find(
      (u) => u.username === username && !u.deactivatedAt,
    );
    return user ? publicUser(user) : undefined;
  }

  /** Public name of an active account, or of a fixture person (leaderboards of people). */
  async publicPerson(id: string) {
    const u = (await this.findUserById(id)) ?? profileFixtures.find((p) => p.id === id);
    if (!u?.username || !u.displayName) return null;
    return { name: u.displayName, username: u.username, avatarUrl: u.avatarUrl ?? null };
  }

  /** Admin (F12): every account, including the personal data (masked by the admin server). */
  async allUsers(): Promise<Me[]> {
    await this.ensureLoaded();
    return Object.values(this.db.users).map(publicUser);
  }

  /** F13: once the waiting period is over the account is gone (the real job deletes it). */
  private isDeleted(u: UserRecord) {
    return !!u.deletesAt && Date.parse(u.deletesAt) <= this.now();
  }

  /** F13: legal acceptances for new accounts and new sellers (the compliance server). */
  private legal: {
    checkNewAccount: (items: unknown) => Promise<MockResult<never> | null>;
    record: (userId: string, items: unknown, appVersion: unknown, device: unknown) => Promise<void>;
    checkSeller: (
      userId: string,
      items: unknown,
      appVersion: unknown,
      device: string | null,
    ) => Promise<MockResult<never> | null>;
  } | null = null;
  setLegalGate(gate: NonNullable<MockAuthServer['legal']>) {
    this.legal = gate;
  }

  /** F13: what must be finished before an account can be deleted (from the compliance mock). */
  private deletionBlockers: (userId: string) => Promise<DeletionBlocker[]> = async () => [];
  setDeletionBlockers(fn: (userId: string) => Promise<DeletionBlocker[]>) {
    this.deletionBlockers = fn;
  }

  /** Admin (F12 Part B): the reserved-names list (a claim can hold a name for one user). */
  private isReserved: (name: string, userId: string | null) => boolean = (name) =>
    reservedUsernames.includes(name);
  setReservedLookup(lookup: (name: string, userId: string | null) => boolean) {
    this.isReserved = lookup;
  }

  /** Admin (F12): who is restricted or suspended. Suspended users can't sign in or call. */
  private accountStatus: (userId: string) => 'active' | 'restricted' | 'suspended' = () => 'active';
  setAccountStatusLookup(lookup: (userId: string) => 'active' | 'restricted' | 'suspended') {
    this.accountStatus = lookup;
  }

  /** Admin (F12): sign a suspended user out everywhere. */
  async revokeSessions(userId: string) {
    await this.ensureLoaded();
    for (const r of Object.values(this.db.refreshTokens)) if (r.userId === userId) r.used = true;
    await this.persist();
  }

  /** F13: the deletion waiting period of a user, if any. */
  async deletionOf(userId: string) {
    await this.ensureLoaded();
    const u = this.db.users[userId];
    return u?.deletesAt && u.deactivatedAt
      ? { deactivatedAt: u.deactivatedAt, deletesAt: u.deletesAt }
      : null;
  }

  /** For other mock services: save after changing a user record from resolveUser. */
  saveUsers() {
    return this.persist();
  }

  /** Stores (F13 badge): the owner's own store summary on /v1/me. The caller saves. */
  setStoreSummary(userId: string, store: NonNullable<Me['store']>) {
    const user = this.db.users[userId];
    if (user?.store) user.store = store;
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${this.random()}`;
  }

  private iso(ms: number) {
    return new Date(ms).toISOString();
  }

  // ── Tokens ────────────────────────────────────────────────────────────────

  private issueTokens(userId: string, deviceId: string): TokenPair {
    const expiresAt = this.now() + this.options.accessTokenTtlSec * 1000;
    const refreshToken = this.id('rt');
    this.db.refreshTokens[refreshToken] = { userId, deviceId, used: false };
    return {
      // The device rides in the mock token so device-bound services (F5 library) can read it;
      // the real API looks it up from the session instead.
      accessToken: `at.${userId}.${expiresAt}.${this.random()}.${deviceId}`,
      accessTokenExpiresAt: this.iso(expiresAt),
      refreshToken,
    };
  }

  /** Resolves the user from an Authorization header, or returns the 401 to send. */
  private async authenticate(authorization: string | undefined) {
    await this.ensureLoaded();
    const token = authorization?.replace(/^Bearer /, '');
    if (!token) return { error: err(401, 'UNAUTHENTICATED', 'Please sign in again.') };
    const [prefix, userId, exp] = token.split('.');
    const user = userId ? this.db.users[userId] : undefined;
    if (
      prefix !== 'at' ||
      !user ||
      this.isDeleted(user) ||
      this.accountStatus(user.id) === 'suspended'
    ) {
      return { error: err(401, 'UNAUTHENTICATED', 'Please sign in again.') };
    }
    if (Number(exp) <= this.now()) {
      return { error: err(401, 'ACCESS_TOKEN_EXPIRED', 'Your session needs refreshing.') };
    }
    return { user };
  }

  // ── Auth ──────────────────────────────────────────────────────────────────

  async requestOtp(
    body: { phone?: string; email?: string; channel?: OtpChannel; purpose?: string },
    flags: { smsDown: boolean; rateLimited: boolean },
    authorization?: string,
  ): Promise<MockResult<OtpChallenge>> {
    await this.ensureLoaded();
    if (flags.rateLimited) {
      return err(429, 'RATE_LIMITED', 'Too many attempts. Try again in 60 seconds.');
    }
    // Step-up (F7, proposed): a code to the signed-in user's own phone; the app sends no
    // destination.
    let stepUpUserId: string | undefined;
    if (body.purpose === 'step_up') {
      const { user, error } = await this.authenticate(authorization);
      if (error) return error;
      if (!user.phone && !user.email) {
        return err(409, 'VALIDATION_ERROR', 'Add a phone number to your account first.');
      }
      stepUpUserId = user.id;
      body = user.phone
        ? { phone: user.phone, channel: body.channel === 'whatsapp' ? 'whatsapp' : 'sms' }
        : { email: user.email!, channel: 'email' };
    }
    const kind = body.phone !== undefined ? 'phone' : 'email';
    const destination = (kind === 'phone' ? body.phone : body.email?.toLowerCase()) ?? '';
    const channel = body.channel ?? (kind === 'phone' ? 'sms' : 'email');

    if (kind === 'phone' && !PHONE.test(destination)) {
      return err(400, 'PHONE_INVALID', 'Enter a valid Nigerian mobile number.');
    }
    if (kind === 'email' && !EMAIL.test(destination)) {
      return err(400, 'VALIDATION_ERROR', 'Enter a valid email address.');
    }
    if ((kind === 'email') !== (channel === 'email')) {
      return err(400, 'VALIDATION_ERROR', 'That channel does not match the destination.');
    }
    if (channel === 'sms' && flags.smsDown) {
      return err(
        503,
        'SMS_UNAVAILABLE',
        'We can’t send SMS right now. Get your code on WhatsApp or by email instead.',
      );
    }

    const now = this.now();
    for (const c of this.challenges.values()) {
      if (c.destination === destination && c.resendAvailableAt > now) {
        const wait = Math.ceil((c.resendAvailableAt - now) / 1000);
        return err(
          429,
          'RATE_LIMITED',
          `Please wait ${wait} seconds before requesting another code.`,
        );
      }
    }
    // A new code replaces any older one for the same destination.
    for (const [id, c] of this.challenges)
      if (c.destination === destination) this.challenges.delete(id);

    const challenge: Challenge = {
      id: this.id('otp'),
      destination,
      kind,
      channel,
      expiresAt: now + OTP_TTL_MS,
      resendAvailableAt: now + OTP_RESEND_MS,
      attempts: 0,
      stepUpUserId,
    };
    this.challenges.set(challenge.id, challenge);
    logger.sensitive(`OTP for ${destination} via ${channel}: ${MOCK_OTP_CODE}`);

    return ok({
      challengeId: challenge.id,
      channel,
      sentTo: kind === 'phone' ? maskPhone(destination) : maskEmail(destination),
      expiresAt: this.iso(challenge.expiresAt),
      resendAvailableAt: this.iso(challenge.resendAvailableAt),
    });
  }

  async verifyOtp(
    body: {
      challengeId?: string;
      code?: string;
      deviceId?: string;
      acceptances?: unknown;
      appVersion?: unknown;
    },
    flags: { rateLimited: boolean; signupsDisabled?: boolean },
  ): Promise<MockResult<AuthSession | StepUpGrant>> {
    await this.ensureLoaded();
    if (flags.rateLimited) {
      return err(429, 'RATE_LIMITED', 'Too many attempts. Try again in 60 seconds.');
    }
    if (!body.deviceId || !/^\d{6}$/.test(body.code ?? '')) {
      return err(400, 'VALIDATION_ERROR', 'Enter the 6-digit code.');
    }
    const challenge = body.challengeId ? this.challenges.get(body.challengeId) : undefined;
    if (!challenge) return err(400, 'OTP_EXPIRED', 'This code has expired. Request a new one.');

    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      return err(400, 'OTP_LOCKED', 'Too many wrong attempts. Request a new code to try again.');
    }
    if (this.now() > challenge.expiresAt) {
      return err(400, 'OTP_EXPIRED', 'This code has expired. Request a new one.');
    }
    if (body.code !== MOCK_OTP_CODE) {
      challenge.attempts += 1;
      const left = OTP_MAX_ATTEMPTS - challenge.attempts;
      return err(
        400,
        'OTP_INVALID',
        left > 0
          ? `That code is not right. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`
          : 'That code is not right. No attempts left — request a new code.',
      );
    }

    if (challenge.stepUpUserId) {
      this.challenges.delete(challenge.id);
      // Step-up: a short-lived, single-use token, not a new session.
      const token = `su_${this.random()}${this.random()}`;
      const expiresAt = this.now() + STEP_UP_TTL_MS;
      this.stepUps.set(token, { userId: challenge.stepUpUserId, expiresAt });
      return ok({ stepUpToken: token, expiresAt: this.iso(expiresAt) });
    }
    let user = Object.values(this.db.users).find((u) =>
      challenge.kind === 'phone'
        ? u.phone === challenge.destination
        : u.email === challenge.destination,
    );
    const isNewUser = !user;
    if (user && this.accountStatus(user.id) === 'suspended') {
      return err(
        403,
        'ACCOUNT_SUSPENDED',
        'This account is suspended. Contact support@nexahub.ng if you think this is a mistake.',
      );
    }
    if (!user && flags.signupsDisabled) {
      return err(
        503,
        'SIGNUPS_DISABLED',
        'New sign-ups are paused for a short while. Please try again later.',
      );
    }
    // F13: a new account accepts the Terms and Privacy policy first. The code was right, so
    // the challenge stays valid: the app sends it again with the acceptances.
    if (!user && this.legal) {
      const refused = await this.legal.checkNewAccount(body.acceptances);
      if (refused) return refused;
    }
    this.challenges.delete(challenge.id);
    if (!user) {
      user = {
        id: this.id('usr'),
        username: null,
        displayName: null,
        avatarUrl: null,
        bio: null,
        phone: challenge.kind === 'phone' ? challenge.destination : null,
        email: challenge.kind === 'email' ? challenge.destination : null,
        emailVerified: challenge.kind === 'email', // proved by receiving the code
        interests: [],
        roles: ['buyer'],
        store: null,
        createdAt: this.iso(this.now()),
        deactivatedAt: null,
        deletesAt: null,
      };
      this.db.users[user.id] = user;
      await this.legal?.record(user.id, body.acceptances, body.appVersion, body.deviceId);
    }
    // F13: signing in during the waiting period no longer cancels deletion on its own; the
    // app shows a banner with Cancel deletion (POST /v1/me/deletion/cancel).

    const deviceId = body.deviceId;
    // A "new sign-in" alert: the account was used on other phones before, never this one.
    const mine = Object.values(this.db.refreshTokens).filter((r) => r.userId === user.id);
    const knownDevice = mine.length === 0 || mine.some((r) => r.deviceId === deviceId);
    const tokens = this.issueTokens(user.id, deviceId);
    await this.persist();
    if (!isNewUser && !knownDevice) {
      for (const listener of this.signInListeners) await listener(user.id, deviceId);
    }
    for (const listener of this.anySignInListeners) await listener(user.id, deviceId);
    return ok({ ...tokens, user: publicUser(user), isNewUser });
  }

  async refresh(body: {
    refreshToken?: string;
    deviceId?: string;
  }): Promise<MockResult<TokenPair>> {
    await this.ensureLoaded();
    const invalid = err(
      401,
      'REFRESH_TOKEN_INVALID',
      'Your session has ended. Please sign in again.',
    );
    const record = body.refreshToken ? this.db.refreshTokens[body.refreshToken] : undefined;
    if (!record || record.deviceId !== body.deviceId) return invalid;
    if (record.used) {
      // Reuse of a rotated token: assume theft, revoke every session for this user.
      for (const r of Object.values(this.db.refreshTokens))
        if (r.userId === record.userId) r.used = true;
      await this.persist();
      return invalid;
    }
    const user = this.db.users[record.userId];
    if (!user || this.isDeleted(user)) return invalid;

    record.used = true;
    const tokens = this.issueTokens(record.userId, record.deviceId);
    await this.persist();
    return ok(tokens);
  }

  async logout(body: { refreshToken?: string }): Promise<MockResult> {
    await this.ensureLoaded();
    if (!body.refreshToken) return err(400, 'VALIDATION_ERROR', 'refreshToken is required.');
    const record = this.db.refreshTokens[body.refreshToken];
    if (record) record.used = true;
    await this.persist();
    return { status: 204, body: null };
  }

  // ── Me ────────────────────────────────────────────────────────────────────

  async getMe(authorization?: string): Promise<MockResult<Me>> {
    const { user, error } = await this.authenticate(authorization);
    return error ?? ok(publicUser(user));
  }

  private usernameStatus(username: string, selfId: string): UsernameAvailability['reason'] {
    if (!USERNAME.test(username)) return 'invalid';
    if (this.isReserved(username, selfId)) return 'reserved';
    const owner = Object.values(this.db.users).find((u) => u.username === username);
    if (owner && owner.id !== selfId) return 'taken';
    if (!owner && takenUsernames.includes(username)) return 'taken';
    return null;
  }

  /** For the onboarding mock (referral codes): a username someone has. */
  async isUsernameTaken(username: string) {
    await this.ensureLoaded();
    return Object.values(this.db.users).some((u) => u.username === username);
  }

  async checkUsername(authorization: string | undefined, username: string) {
    const { user, error } = await this.authenticate(authorization);
    if (error) return error;
    const reason = this.usernameStatus(username.toLowerCase(), user.id);
    return ok<UsernameAvailability>({ username, available: reason === null, reason });
  }

  async updateMe(authorization: string | undefined, patch: MeUpdate): Promise<MockResult<Me>> {
    const { user, error } = await this.authenticate(authorization);
    if (error) return error;
    if (!patch || Object.keys(patch).length === 0) {
      return err(400, 'VALIDATION_ERROR', 'Nothing to update.');
    }
    if (patch.displayName !== undefined && !patch.displayName.trim()) {
      return err(400, 'VALIDATION_ERROR', 'Enter your name.');
    }
    if (patch.bio && patch.bio.length > 160) {
      return err(400, 'VALIDATION_ERROR', 'Bio must be 160 characters or fewer.');
    }
    if (patch.username !== undefined) {
      const reason = this.usernameStatus(patch.username, user.id);
      if (reason === 'invalid') {
        return err(
          400,
          'USERNAME_INVALID',
          'Usernames are 3–20 characters, start with a letter, and use only a–z, 0–9 and _.',
        );
      }
      if (reason === 'reserved')
        return err(409, 'USERNAME_RESERVED', 'That username isn’t available.');
      if (reason === 'taken') return err(409, 'USERNAME_TAKEN', 'That username is taken.');
    }
    if (patch.email !== undefined) {
      const email = patch.email.toLowerCase();
      if (!EMAIL.test(email)) return err(400, 'VALIDATION_ERROR', 'Enter a valid email address.');
      if (Object.values(this.db.users).some((u) => u.email === email && u.id !== user.id)) {
        return err(409, 'EMAIL_TAKEN', 'That email is already linked to another account.');
      }
    }
    if (patch.interests !== undefined) {
      const slugs = new Set(categories.map((c) => c.slug));
      if (patch.interests.length > 3)
        return err(400, 'VALIDATION_ERROR', 'Choose up to 3 interests.');
      if (
        new Set(patch.interests).size !== patch.interests.length ||
        patch.interests.some((i) => !slugs.has(i))
      ) {
        return err(400, 'VALIDATION_ERROR', 'Choose interests from the list.');
      }
    }

    if (patch.displayName !== undefined) user.displayName = patch.displayName.trim();
    if (patch.username !== undefined) user.username = patch.username;
    if (patch.bio !== undefined) user.bio = patch.bio?.trim() || null;
    if (patch.interests !== undefined) user.interests = patch.interests;
    if (patch.email !== undefined && patch.email.toLowerCase() !== user.email) {
      user.email = patch.email.toLowerCase();
      user.emailVerified = false;
      logger.sensitive(`Verification link sent to ${user.email}`);
    }
    await this.persist();
    return ok(publicUser(user));
  }

  async becomeSeller(
    authorization?: string,
    body?: { acceptances?: unknown; appVersion?: unknown },
  ): Promise<MockResult<Me>> {
    const { user, error } = await this.authenticate(authorization);
    if (error) return error;
    if (!user.roles.includes('seller')) {
      // F13: the Seller agreement and Prohibited items policy come first.
      const refused = await this.legal?.checkSeller(
        user.id,
        body?.acceptances,
        body?.appVersion,
        this.deviceOf(authorization),
      );
      if (refused) return refused;
      user.roles = [...user.roles, 'seller'];
    }
    await this.persist();
    return ok(publicUser(user));
  }

  async sendEmailVerification(authorization?: string) {
    const { user, error } = await this.authenticate(authorization);
    if (error) return error;
    if (!user.email) return err(400, 'VALIDATION_ERROR', 'Add an email address first.');
    if (user.emailVerified) return err(400, 'VALIDATION_ERROR', 'Your email is already verified.');
    logger.sensitive(`Verification link re-sent to ${user.email}`);
    return ok({ sentTo: maskEmail(user.email) }, 202);
  }

  async deleteMe(
    authorization: string | undefined,
    body: { confirmation?: string },
    stepUpToken?: string,
  ) {
    const { user, error } = await this.authenticate(authorization);
    if (error) return error;
    if (body?.confirmation !== 'DELETE') {
      return err(400, 'VALIDATION_ERROR', 'Type DELETE to confirm.');
    }
    if (user.deletesAt) {
      return err(409, 'INVALID_STATE', 'Your account is already scheduled for deletion.');
    }
    // F13: blockers first (nothing changes, the step-up is kept), then the OTP step-up.
    const blockers = await this.deletionBlockers(user.id);
    if (blockers.length) {
      return {
        status: 409,
        body: {
          code: 'DELETION_BLOCKED',
          message: 'Finish these first, then delete your account.',
          details: { blockers },
        },
      } as MockResult<never>;
    }
    if (!this.consumeStepUp(user.id, stepUpToken)) {
      return err(403, 'STEP_UP_REQUIRED', 'Confirm it’s you with the code we send to your phone.');
    }
    const now = this.now();
    user.deactivatedAt = this.iso(now);
    user.deletesAt = this.iso(now + DELETION_GRACE_DAYS * 86_400_000);
    for (const r of Object.values(this.db.refreshTokens)) if (r.userId === user.id) r.used = true;
    await this.persist();
    return ok({ deactivatedAt: user.deactivatedAt, deletesAt: user.deletesAt }, 202);
  }

  /** F13: pending → ready (link for 15 minutes) → expired, by the clock. */
  private exportView(e: DataExport | undefined): DataExport {
    if (!e) return { status: 'none', requestedAt: null, readyAt: null, url: null, expiresAt: null };
    const now = this.now();
    const requested = Date.parse(e.requestedAt!);
    const readyAt = requested + DATA_EXPORT_READY_MS;
    if (now < readyAt)
      return { ...e, status: 'pending', readyAt: null, url: null, expiresAt: null };
    const expiresAt = readyAt + DATA_EXPORT_LINK_TTL_MS;
    if (now >= expiresAt) {
      return {
        ...e,
        status: 'expired',
        readyAt: this.iso(readyAt),
        url: null,
        expiresAt: this.iso(expiresAt),
      };
    }
    return {
      ...e,
      status: 'ready',
      readyAt: this.iso(readyAt),
      url: `${MOCK_EXPORT_ORIGIN}/${encodeURIComponent(e.requestedAt!)}.json?signature=mock&expires=${expiresAt}`,
      expiresAt: this.iso(expiresAt),
    };
  }

  async getDataExport(authorization?: string) {
    const { user, error } = await this.authenticate(authorization);
    if (error) return error;
    return ok<DataExport>(this.exportView(this.db.exports[user.id]));
  }

  async requestDataExport(authorization?: string) {
    const { user, error } = await this.authenticate(authorization);
    if (error) return error;
    const existing = this.exportView(this.db.exports[user.id]);
    if (existing.status === 'pending') {
      return err(
        409,
        'EXPORT_IN_PROGRESS',
        'We’re already preparing your data. It’s ready in a few minutes.',
      );
    }
    const created: DataExport = {
      status: 'pending',
      requestedAt: this.iso(this.now()),
      readyAt: null,
      url: null,
      expiresAt: null,
    };
    this.db.exports[user.id] = created;
    await this.persist();
    return ok(this.exportView(created), 202);
  }

  /** F13: the export file (mock): who you are and what you accepted, never tokens. */
  async exportFile(url: string) {
    await this.ensureLoaded();
    const entry = Object.entries(this.db.exports).find(
      ([, e]) =>
        e.requestedAt &&
        url.startsWith(`${MOCK_EXPORT_ORIGIN}/${encodeURIComponent(e.requestedAt)}.json`),
    );
    if (!entry) return null;
    const [userId, e] = entry;
    if (this.exportView(e).status !== 'ready') return null;
    const user = this.db.users[userId];
    return user ? { exportedAt: this.iso(this.now()), profile: publicUser(user) } : null;
  }

  async cancelDeletion(authorization?: string): Promise<MockResult<Me>> {
    const { user, error } = await this.authenticate(authorization);
    if (error) return error;
    if (!user.deletesAt) {
      return err(409, 'INVALID_STATE', 'Your account isn’t scheduled for deletion.');
    }
    user.deactivatedAt = null;
    user.deletesAt = null;
    await this.persist();
    return ok(publicUser(user));
  }
}
