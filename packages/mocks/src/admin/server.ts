import type { MockComplianceServer } from '../compliance/server';
import { AdminKyc } from './kyc';
import { AdminDiscovery } from './discovery';
import { AdminPartC } from './part-c';
import { AdminPartR8 } from './part-r8';
import type { MockReferralServer } from '../referrals/server';
import { AdminPhysical } from './physical';
import { AdminServices } from './services';
import { AdminEarnerPart } from './earner';
import { AdminCampaigns } from './campaigns';
import { AdminEvents } from './events';
import { AdminEarnerGrowthPart, type GrowthServers } from './earner-growth';
import type { MockEarnerServer } from '../earner/server';
import { AdminReviews } from './reviews';
import type { MockReviewServer } from '../reviews/server';
import {
  type RuleLine,
  ADMIN_IDLE_TIMEOUT_SEC,
  ADMIN_REASON_MAX,
  ADMIN_REASON_MIN,
  type AdminActor,
  type AdminExport,
  type AdminFlag,
  type AdminMe,
  type AdminPermission,
  type AdminRevealedValue,
  type AdminRole,
  type AdminSearchResult,
  type AdminSession,
  type AdminStatusChange,
  type AdminTwoStepChallenge,
  type AdminUserDetail,
  type AdminUserStatus,
  type AdminUserSummary,
  type AuditEntry,
  type AuditTargetType,
  type KillSwitch,
  type KillSwitchKey,
  type Me,
  type Role,
} from '@nexa/api-contract';

import type { MockBundleServer } from '../bundles/server';
import type { MockImportServer } from '../imports/server';
import type { MockMembershipServer } from '../memberships/server';
import type { MockPhysicalOrderServer } from '../physical/orders';
import type { MockServiceServer } from '../services/server';
import type { MockTipServer } from '../tips/server';
import type { MockAuthServer, MockResult } from '../auth/server';
import type { MockChatServer } from '../chat/server';
import type { MockDisputeServer } from '../disputes/server';
import type { MockLibraryServer } from '../library/server';
import type { MockStoreServer } from '../stores/server';
import type { MockEarningsServer } from '../earnings/server';
import type { MockOrderServer } from '../orders/server';
import type { MockProductServer } from '../products/server';
import {
  adminAccounts,
  FLAG_CATALOGUE,
  KILL_SWITCH_CATALOGUE,
  MOCK_ADMIN_PASSWORD,
  MOCK_ADMIN_TWO_STEP_CODE,
  ROLE_LABEL,
  ROLE_PERMISSIONS,
  ROLE_SECTIONS,
  ADJUSTMENT_SUPER_ADMIN_ABOVE_KOBO,
} from './catalogue';
import { AUTO_RELEASE_MS, HOUR } from '../services/rules';
import { naira } from '../earner/shared';
import { directoryUsers, type DirectoryUser } from './directory';
import { AdminPartB } from './part-b';
import { AdminCampusPart } from './campus';
import type { MockCampusServer } from '../campus/server';

export type MockAdminServerOptions = {
  auth: MockAuthServer;
  products?: MockProductServer;
  orders?: MockOrderServer;
  earnings?: MockEarningsServer;
  /** Part B (moderation, reports, lists, disputes). */
  stores?: MockStoreServer;
  library?: MockLibraryServer;
  chat?: MockChatServer;
  disputes?: MockDisputeServer;
  /** F13: KYC queue and the user's compliance facts. */
  compliance?: MockComplianceServer;
  /** R1: reported tip messages (moderation queue) and bundle facts for order views. */
  tips?: MockTipServer;
  bundles?: MockBundleServer;
  /** R2: imports (support and super-admin can cancel a stuck one). */
  imports?: MockImportServer;
  memberships?: MockMembershipServer;
  /** R5 Part B: physical orders, couriers and the WhatsApp log. */
  physicalOrders?: MockPhysicalOrderServer;
  /** R9 Part B: service orders and their escrow. */
  services?: MockServiceServer;
  /** R12: Earner levels. */
  earner?: MockEarnerServer;
  /** R12 Part B: leaderboards, challenges, rewards and airdrops. */
  earnerGrowth?: GrowthServers;
  /** R11: reviews and badges. */
  reviews?: MockReviewServer;
  now?: () => number;
  random?: () => string;
  environment?: AdminMe['environment'];
};

export type Account = (typeof adminAccounts)[number];

/** F12 Part C: an admin account as the server keeps it (role and status can change). */
export type AccountRecord = Account & {
  status: 'active' | 'disabled';
  twoStep: 'set' | 'reset_pending';
  lastSignInAt: number | null;
  createdAt: number;
  version: number;
};

type Session = {
  token: string;
  adminId: string;
  createdAt: number;
  lastSeenAt: number;
};

type TwoStep = { token: string; adminId: string; expiresAt: number; attempts: number };

type Moderation = {
  status: AdminUserStatus;
  reason: string | null;
  history: AdminStatusChange[];
  version: number;
};

type SwitchState = {
  switchedOff: boolean;
  changedAt: string | null;
  changedBy: AdminActor | null;
  reason: string | null;
  version: number;
};

type FlagState = {
  enabled: boolean;
  updatedAt: string | null;
  updatedBy: AdminActor | null;
  version: number;
};

type Db = {
  sessions: Map<string, Session>;
  twoSteps: Map<string, TwoStep>;
  failedSignIns: Map<string, { count: number; until: number }>;
  moderation: Map<string, Moderation>;
  switches: Map<KillSwitchKey, SwitchState>;
  flags: Map<string, FlagState>;
  audit: AuditEntry[];
  seq: number;
  /** F12 Part C: admin accounts (start as the catalogue's five). */
  accounts: AccountRecord[];
  /** R4: strikes per user from removed listings (counterfeit, copied photos). */
  strikes: Map<string, number>;
};

/** M-03: the numbers the panel shows in its own sentences. */
const ADMIN_RULE_LINES: RuleLine[] = [
  {
    id: 'admin_adjustment_approval',
    text: `Above ${naira(ADJUSTMENT_SUPER_ADMIN_ABOVE_KOBO)}, a super-admin has to approve it.`,
  },
  {
    id: 'admin_escrow_release',
    text: `The money stays in escrow until the buyer approves, or ${AUTO_RELEASE_MS / HOUR} hours after delivery.`,
  },
];

const ABSOLUTE_SESSION_MS = 12 * 3_600_000;
const TWO_STEP_TTL_MS = 5 * 60_000;
const MAX_SIGN_IN_FAILURES = 5;
const SIGN_IN_LOCK_MS = 15 * 60_000;
const REVEAL_TTL_MS = 60_000;
const EXPORT_MAX_ROWS = 10_000;

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

/** Masks: never more than the last 4 digits; email keeps the first letter and the domain. */
export function maskPhoneAdmin(e164: string) {
  return `+234 ••• ••• ${e164.slice(-4)}`;
}
export function maskEmailAdmin(email: string) {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 1)}•••@${domain}`;
}
export function maskAccountAdmin(number: string) {
  return `•••• ${number.slice(-4)}`;
}

const encodeCursor = (offset: number) => `adm_${offset.toString(36)}`;
const decodeCursor = (cursor: string) =>
  cursor.startsWith('adm_') ? parseInt(cursor.slice(4), 36) : NaN;

/** One row of the users table, server side (with the unmasked values it never sends). */
type UserRow = {
  id: string;
  displayName: string | null;
  username: string | null;
  phone: string | null;
  email: string | null;
  roles: Role[];
  store: { id: string; name: string; slug: string } | null;
  joinedAt: string;
  lastActiveAt: string | null;
  ordersCount: number;
  salesCount: number;
  productsCount: number;
  openDisputes: number;
  bank: { bankName: string; accountNumber: string } | null;
};

export type Fail = { error: MockResult<never> };
export type Authed = Fail | { account: Account };

const STATUS_PERMISSION: Record<Exclude<AdminUserStatus, 'active'>, AdminPermission> = {
  restricted: 'users.restrict',
  suspended: 'users.suspend',
};

/**
 * Fake admin backend (F12, Part A). Checks the role on EVERY call (FORBIDDEN_ROLE), needs a
 * reason for every change (REASON_REQUIRED), refuses stale versions (STALE_VERSION) and writes
 * an audit entry for every action. Kill switches drive the other mock servers.
 */
export class MockAdminServer {
  private db: Db = this.fresh();
  readonly now: () => number;
  private readonly random: () => string;
  /** Moderation, reports, lists and the disputes console (Part B). */
  readonly partB: AdminPartB;
  /** F13 KYC queue. */
  readonly kyc: AdminKyc;
  /** Payouts, ledger, adjustments, featured, metrics, admin accounts (Part C). */
  readonly partC: AdminPartC;
  /** R10: collections, feed weights and preview, leaderboard exclusions. */
  readonly discovery: AdminDiscovery;
  /** R8: referral reviews, campus ambassadors, monthly ambassador pay. */
  readonly partR8: AdminPartR8;
  /** R5 Part B: physical orders, couriers, WhatsApp log. */
  readonly physical: AdminPhysical;
  /** R9 Part B: service orders. */
  readonly services: AdminServices;
  /** R12: levels and fraud resets. */
  readonly earner: AdminEarnerPart;
  /** R12 Part B. */
  readonly growth: AdminEarnerGrowthPart;
  /** R14: campaigns, posts, views, brands. */
  readonly campaigns: AdminCampaigns;
  /** R15: events, trusted organisers, early payouts and check-ins. */
  readonly events: AdminEvents;
  /** R11: review moderation, bombing alerts, Verified approvals, badge criteria. */
  readonly reviews: AdminReviews;

  constructor(readonly options: MockAdminServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.random = options.random ?? (() => Math.random().toString(36).slice(2, 12));
    options.auth.setAccountStatusLookup((id) => this.statusOf(id));
    options.auth.onReset(async () => this.reset());
    this.partB = new AdminPartB(this);
    this.kyc = new AdminKyc(this);
    this.partC = new AdminPartC(this);
    this.discovery = new AdminDiscovery(this);
    this.partR8 = new AdminPartR8(this);
    this.physical = new AdminPhysical(this);
    this.services = new AdminServices(this);
    this.campus = new AdminCampusPart(this);
    this.earner = new AdminEarnerPart(this);
    this.growth = new AdminEarnerGrowthPart(this);
    this.campaigns = new AdminCampaigns(this);
    this.events = new AdminEvents(this);
    this.reviews = new AdminReviews(this);
  }

  /** R7: student verification queue and campus management (proposed). */
  readonly campus: AdminCampusPart;

  setCampus(campus: MockCampusServer) {
    this.campus.attach(campus);
  }

  /** Wired after construction (R11). */
  setReviews(reviews: MockReviewServer) {
    this.options.reviews = reviews;
  }

  /** Wired after construction (the physical orders mock needs disputes and earnings first). */
  setPhysicalOrders(physicalOrders: MockPhysicalOrderServer) {
    this.options.physicalOrders = physicalOrders;
  }

  setServices(services: MockServiceServer) {
    this.options.services = services;
  }

  setEarnerGrowth(servers: GrowthServers) {
    this.options.earnerGrowth = servers;
  }

  setEarner(earner: MockEarnerServer) {
    this.options.earner = earner;
  }

  /** R8: the referral mock (created after this server); reserved names apply to codes too. */
  attachReferrals(referrals: MockReferralServer) {
    this.partR8.attach(referrals);
    referrals.setReservedLookup((name, userId) => this.partB.isReservedName(name, userId));
  }

  private fresh(): Db {
    return {
      sessions: new Map(),
      twoSteps: new Map(),
      failedSignIns: new Map(),
      moderation: new Map(),
      switches: new Map(
        KILL_SWITCH_CATALOGUE.map((s) => [
          s.key,
          { switchedOff: false, changedAt: null, changedBy: null, reason: null, version: 1 },
        ]),
      ),
      flags: new Map(
        FLAG_CATALOGUE.map((f) => [
          f.key,
          { enabled: false, updatedAt: null, updatedBy: null, version: 1 },
        ]),
      ),
      audit: [],
      seq: 1,
      accounts: adminAccounts.map((a) => ({
        ...a,
        status: 'active' as const,
        twoStep: 'set' as const,
        lastSignInAt: null,
        createdAt: Date.parse('2026-10-01T09:00:00Z'),
        version: 1,
      })),
      strikes: new Map(),
    };
  }

  /** Strikes keep a seller out of the feed and collections (R10) and off the badges (R11). */
  strikesOf(userId: string) {
    return this.db.strikes.get(userId) ?? 0;
  }

  /** @internal Part B: a removed listing adds a strike to the seller. */
  addStrike(userId: string) {
    this.db.strikes.set(userId, (this.db.strikes.get(userId) ?? 0) + 1);
  }

  /** GET /admin/v1/products/{id}/inventory (R4): read only; moderation or reports viewers. */
  async productInventory(authorization: string | undefined, productId: string) {
    const auth = this.guard(authorization, null);
    if ('error' in auth) return auth.error;
    const role = auth.account.role;
    if (!this.can(role, 'moderation.view') && !this.can(role, 'reports.view')) {
      return this.forbidden(role);
    }
    const inventory = await this.options.products?.physical?.adminInventory(productId);
    if (!inventory) return err(404, 'NOT_FOUND', 'That product has no stock to show.');
    return ok(inventory);
  }

  /** @internal Part C: the admin accounts (live records). */
  accountsList() {
    return this.db.accounts;
  }

  /** @internal Part C: end every session (and pending two-step) of one admin. */
  endSessionsOf(adminId: string) {
    for (const [token, s] of this.db.sessions)
      if (s.adminId === adminId) this.db.sessions.delete(token);
    for (const [token, t] of this.db.twoSteps)
      if (t.adminId === adminId) this.db.twoSteps.delete(token);
  }

  async reset() {
    this.db = this.fresh();
    this.partB.reset();
    this.partC.reset();
    await this.options.earnings?.setPayoutsDisabled(false);
  }

  /** @internal shared with part-b.ts */
  iso(ms = this.now()) {
    return new Date(ms).toISOString();
  }

  /** @internal shared with part-b.ts */
  id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${this.random()}`;
  }

  // ── For the other mock servers ─────────────────────────────────────────────

  /** Restricted users can't publish, upload or sell; suspended ones can't sign in. */
  statusOf(userId: string): AdminUserStatus {
    return this.db.moderation.get(userId)?.status ?? 'active';
  }

  /** The kill switches as request flags (merged with the Dev settings ones). */
  async switchFlags() {
    const off = (k: KillSwitchKey) => this.db.switches.get(k)?.switchedOff ?? false;
    return {
      checkoutDisabled: off('checkout'),
      signupsDisabled: off('signups'),
      publishingDisabled: off('publishing'),
      uploadsDisabled: off('uploads'),
    };
  }

  /** Whether a release-module flag is on (for the other mock servers). */
  flagOn(key: string) {
    return this.db.flags.get(key)?.enabled === true;
  }

  /** GET /v1/flags (proposed): the app's flag values. */
  appFlags() {
    const flags: Record<string, boolean> = {};
    let updatedAt = '2026-12-01T00:00:00Z';
    for (const f of FLAG_CATALOGUE) {
      const s = this.db.flags.get(f.key)!;
      flags[f.key] = s.enabled;
      if (s.updatedAt && s.updatedAt > updatedAt) updatedAt = s.updatedAt;
    }
    return ok({ flags, updatedAt });
  }

  /** Test helper: the audit log, newest first (no role filter). */
  auditEntries() {
    return [...this.db.audit];
  }

  // ── Sessions ───────────────────────────────────────────────────────────────

  /** @internal shared with part-b.ts */
  actor(a: Account): AdminActor {
    return { id: a.id, name: a.name, role: a.role };
  }

  private meOf(a: Account): AdminMe {
    return {
      id: a.id,
      name: a.name,
      email: a.email,
      role: a.role,
      // R7: the student sections show only while the student marketplace is on.
      sections: ROLE_SECTIONS[a.role].filter(
        (s) => (s !== 'students' && s !== 'campuses') || this.campus.on(),
      ),
      permissions: [...ROLE_PERMISSIONS[a.role]],
      idleTimeoutSec: ADMIN_IDLE_TIMEOUT_SEC,
      environment: this.options.environment ?? 'mock',
      rules: ADMIN_RULE_LINES,
    };
  }

  /** The admin behind a bearer token (sliding 15-minute idle timeout), or the 401. */
  private authenticate(authorization: string | undefined): Authed {
    const token = authorization?.replace(/^Bearer /, '') ?? '';
    if (this.db.twoSteps.has(token)) {
      return {
        error: err(
          401,
          'TWO_STEP_REQUIRED',
          'Enter the code from your authenticator app to finish signing in.',
        ),
      };
    }
    const session = this.db.sessions.get(token);
    const now = this.now();
    if (
      !session ||
      now - session.lastSeenAt > ADMIN_IDLE_TIMEOUT_SEC * 1000 ||
      now - session.createdAt > ABSOLUTE_SESSION_MS
    ) {
      if (session) this.db.sessions.delete(token);
      return {
        error: err(
          401,
          'SESSION_EXPIRED',
          'You were signed out after 15 minutes without activity. Sign in again.',
        ),
      };
    }
    const account = this.db.accounts.find((a) => a.id === session.adminId);
    if (!account || account.status !== 'active') {
      this.db.sessions.delete(token);
      return { error: err(401, 'SESSION_EXPIRED', 'Your admin access changed. Sign in again.') };
    }
    session.lastSeenAt = now;
    return { account };
  }

  /** Authenticate and check one permission. Every endpoint goes through here. */
  /** @internal shared with part-b.ts */
  guard(authorization: string | undefined, permission: AdminPermission | null): Authed {
    const auth = this.authenticate(authorization);
    if ('error' in auth) return auth;
    if (permission && !this.can(auth.account.role, permission)) {
      return { error: this.forbidden(auth.account.role) };
    }
    return auth;
  }

  /** @internal shared with part-b.ts */
  can(role: AdminRole, permission: AdminPermission) {
    return ROLE_PERMISSIONS[role].includes(permission);
  }

  /** @internal shared with part-b.ts */
  forbidden(role: AdminRole) {
    return err(
      403,
      'FORBIDDEN_ROLE',
      `Your role (${ROLE_LABEL[role]}) can’t do this. Ask an admin who can, or a super-admin.`,
    );
  }

  /** @internal shared with part-b.ts */
  checkReason(reason: unknown): Fail | { reason: string } {
    const text = typeof reason === 'string' ? reason.trim() : '';
    if (text.length < ADMIN_REASON_MIN || text.length > ADMIN_REASON_MAX) {
      return {
        error: err(
          400,
          'REASON_REQUIRED',
          `Add a reason (${ADMIN_REASON_MIN}–${ADMIN_REASON_MAX} characters). It goes in the audit log.`,
        ),
      };
    }
    return { reason: text };
  }

  /** @internal shared with part-b.ts */
  checkVersion(expected: unknown, current: number) {
    if (typeof expected !== 'number' || !Number.isInteger(expected)) {
      return err(400, 'VALIDATION_ERROR', 'expectedVersion is required.');
    }
    if (expected !== current) {
      return err(
        409,
        'STALE_VERSION',
        'Someone changed this while you were looking. Reload to see the latest.',
      );
    }
    return null;
  }

  /** @internal shared with part-b.ts */
  audit(
    account: Account,
    action: string,
    target: { type: AuditTargetType; id: string; label: string },
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
    reason: string | null,
  ) {
    this.db.audit.unshift({
      id: this.id('aud'),
      at: this.iso(),
      actor: this.actor(account),
      action,
      target,
      before,
      after,
      reason,
    });
  }

  async signIn(body: {
    email?: string;
    password?: string;
  }): Promise<MockResult<AdminTwoStepChallenge>> {
    const email = (body.email ?? '').trim().toLowerCase();
    const now = this.now();
    const failed = this.db.failedSignIns.get(email);
    if (failed && failed.count >= MAX_SIGN_IN_FAILURES && failed.until > now) {
      return err(429, 'RATE_LIMITED', 'Too many tries. Wait 15 minutes, then try again.');
    }
    const account = this.db.accounts.find((a) => a.email === email && a.status === 'active');
    if (!account || body.password !== MOCK_ADMIN_PASSWORD) {
      const count = (failed && failed.until > now ? failed.count : 0) + 1;
      this.db.failedSignIns.set(email, { count, until: now + SIGN_IN_LOCK_MS });
      return err(
        401,
        'INVALID_CREDENTIALS',
        'That email and password don’t match an admin account.',
      );
    }
    this.db.failedSignIns.delete(email);
    const token = `tsk_${this.random()}${this.random()}`;
    const expiresAt = now + TWO_STEP_TTL_MS;
    this.db.twoSteps.set(token, { token, adminId: account.id, expiresAt, attempts: 0 });
    return ok({
      twoStepToken: token,
      method: 'authenticator' as const,
      expiresAt: this.iso(expiresAt),
    });
  }

  async twoStep(body: { twoStepToken?: string; code?: string }): Promise<MockResult<AdminSession>> {
    const pending = this.db.twoSteps.get(body.twoStepToken ?? '');
    if (!pending || pending.expiresAt < this.now() || pending.attempts >= 5) {
      if (pending) this.db.twoSteps.delete(pending.token);
      return err(400, 'TWO_STEP_EXPIRED', 'That sign-in took too long. Start again.');
    }
    if (body.code !== MOCK_ADMIN_TWO_STEP_CODE) {
      pending.attempts += 1;
      return err(400, 'TWO_STEP_INVALID', 'That code isn’t right. Try the newest one.');
    }
    this.db.twoSteps.delete(pending.token);
    const account = this.db.accounts.find((a) => a.id === pending.adminId)!;
    const token = `adm.${this.random()}${this.random()}`;
    const now = this.now();
    account.lastSignInAt = now;
    // Mock: a reset two-step is set up again with the mock code on the next sign-in.
    account.twoStep = 'set';
    this.db.sessions.set(token, { token, adminId: account.id, createdAt: now, lastSeenAt: now });
    this.audit(
      account,
      'auth.sign_in',
      { type: 'admin_session', id: account.id, label: account.name },
      null,
      null,
      null,
    );
    return ok({
      accessToken: token,
      idleTimeoutSec: ADMIN_IDLE_TIMEOUT_SEC,
      expiresAt: this.iso(now + ABSOLUTE_SESSION_MS),
      admin: this.meOf(account),
    });
  }

  async signOut(authorization: string | undefined): Promise<MockResult> {
    const token = authorization?.replace(/^Bearer /, '') ?? '';
    const session = this.db.sessions.get(token);
    if (session) {
      this.db.sessions.delete(token);
      const account = this.db.accounts.find((a) => a.id === session.adminId)!;
      this.audit(
        account,
        'auth.sign_out',
        { type: 'admin_session', id: account.id, label: account.name },
        null,
        null,
        null,
      );
    }
    return { status: 204, body: null };
  }

  async me(authorization: string | undefined): Promise<MockResult<AdminMe>> {
    const auth = this.guard(authorization, null);
    if ('error' in auth) return auth.error;
    return ok(this.meOf(auth.account));
  }

  // ── Users ──────────────────────────────────────────────────────────────────

  private moderationOf(id: string): Moderation {
    let m = this.db.moderation.get(id);
    if (!m) {
      m = { status: 'active', reason: null, history: [], version: 1 };
      this.db.moderation.set(id, m);
    }
    return m;
  }

  private async rows(): Promise<UserRow[]> {
    const now = this.now();
    const real = await this.options.auth.allUsers();
    const orders = (await this.options.orders?.allOrders()) ?? [];
    const paid = new Set(['paid', 'fulfilled', 'completed']);
    const listed = (await this.options.products?.listedRecords()) ?? [];
    const rows: UserRow[] = [];
    for (const u of real) rows.push(await this.rowOf(u, orders, paid, listed, now));
    for (const d of directoryUsers(now)) rows.push(this.directoryRow(d));
    return rows;
  }

  private async rowOf(
    u: Me,
    orders: { userId: string; status: string }[],
    paid: Set<string>,
    listed: { storeSlug: string }[],
    now: number,
  ): Promise<UserRow> {
    const seller = u.roles.includes('seller');
    return {
      id: u.id,
      displayName: u.displayName,
      username: u.username,
      phone: u.phone,
      email: u.email,
      roles: u.roles,
      store: u.store ? { id: u.store.id, name: u.store.name, slug: u.store.slug } : null,
      joinedAt: u.createdAt,
      lastActiveAt: this.iso(now - 2 * 3_600_000),
      ordersCount: orders.filter((o) => o.userId === u.id && paid.has(o.status)).length,
      salesCount: seller ? ((await this.options.earnings?.salesCountOf(u.id)) ?? 0) : 0,
      productsCount: u.store ? listed.filter((p) => p.storeSlug === u.store!.slug).length : 0,
      openDisputes: 0,
      bank: seller ? ((await this.options.earnings?.adminPayoutAccount(u.id)) ?? null) : null,
    };
  }

  private directoryRow(d: DirectoryUser): UserRow {
    return { ...d, productsCount: d.store ? d.productsCount : 0, openDisputes: 0 };
  }

  private summary(row: UserRow): AdminUserSummary {
    const m = this.db.moderation.get(row.id);
    return {
      id: row.id,
      displayName: row.displayName,
      username: row.username,
      phone: row.phone ? { masked: maskPhoneAdmin(row.phone) } : null,
      email: row.email ? { masked: maskEmailAdmin(row.email) } : null,
      roles: row.roles,
      status: m?.status ?? 'active',
      store: row.store,
      joinedAt: row.joinedAt,
      lastActiveAt: row.lastActiveAt,
      ordersCount: row.ordersCount,
      salesCount: row.salesCount,
      version: m?.version ?? 1,
    };
  }

  private async detail(row: UserRow, role: AdminRole): Promise<AdminUserDetail> {
    const s = this.summary(row);
    const m = this.db.moderation.get(row.id);
    const status = s.status;
    return {
      ...s,
      bankAccount: row.bank
        ? {
            bankName: row.bank.bankName,
            accountNumber: { masked: maskAccountAdmin(row.bank.accountNumber) },
          }
        : null,
      statusReason: m?.reason ?? null,
      // F13: filled from the legal/verification servers in the mock step.
      compliance: (await this.options.compliance?.complianceOf(row.id)) ?? {
        tier: 0,
        tierHistory: [],
        acceptances: [],
        consents: [],
        deletesAt: null,
      },
      statusHistory: m ? [...m.history] : [],
      productsCount: row.productsCount,
      openDisputes: row.openDisputes,
      strikes: this.db.strikes.get(row.id) ?? 0,
      can: {
        restrict: status === 'active' && this.can(role, 'users.restrict'),
        suspend: status !== 'suspended' && this.can(role, 'users.suspend'),
        reinstate: status !== 'active' && this.can(role, STATUS_PERMISSION[status]),
        revealContact: this.can(role, 'users.reveal_contact') && !!(row.phone || row.email),
        revealBank: this.can(role, 'users.reveal_bank') && !!row.bank,
      },
    };
  }

  private filterUsers(rows: UserRow[], query: Map<string, string>) {
    const q = (query.get('q') ?? '').trim().toLowerCase();
    const role = query.get('role');
    const status = query.get('status');
    const from = query.get('joinedFrom');
    const to = query.get('joinedTo');
    const sort = query.get('sort') ?? '-joined';
    const out = rows.filter((r) => {
      const st = this.statusOf(r.id);
      if (role && !r.roles.includes(role as Role)) return false;
      if (role === 'buyer' && r.roles.includes('seller')) return false;
      if (status && st !== status) return false;
      if (from && r.joinedAt.slice(0, 10) < from) return false;
      if (to && r.joinedAt.slice(0, 10) > to) return false;
      if (q && !this.matches(r, q)) return false;
      return true;
    });
    const key = sort.replace(/^-/, '');
    const dir = sort.startsWith('-') ? -1 : 1;
    const value = (r: UserRow) =>
      key === 'name'
        ? (r.displayName ?? r.username ?? '').toLowerCase()
        : key === 'last_active'
          ? (r.lastActiveAt ?? '')
          : r.joinedAt;
    out.sort((a, b) =>
      value(a) < value(b) ? -dir : value(a) > value(b) ? dir : a.id < b.id ? -1 : 1,
    );
    return out;
  }

  private matches(r: UserRow, q: string) {
    const digits = q.replace(/\D/g, '');
    return (
      (r.displayName ?? '').toLowerCase().includes(q) ||
      (r.username ?? '').toLowerCase().includes(q.replace(/^@/, '')) ||
      r.id.toLowerCase() === q ||
      (r.store?.slug ?? '').includes(q) ||
      (r.store?.name ?? '').toLowerCase().includes(q) ||
      (digits.length === 4 && !!r.phone?.endsWith(digits))
    );
  }

  // ── R2 imports (support, super-admin) ─────────────────────────────────────

  /** Wired after construction (the imports mock needs the notification worker). */
  setImports(imports: MockImportServer) {
    this.options.imports = imports;
  }

  async listImports(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.guard(authorization, 'imports.view');
    if ('error' in auth) return auth.error;
    const status = query.get('status') || undefined;
    const kind = query.get('kind') || undefined;
    if (
      status &&
      !['ready_for_review', 'running', 'completed', 'cancelled', 'failed'].includes(status)
    ) {
      return err(400, 'VALIDATION_ERROR', 'Unknown status.');
    }
    if (kind && kind !== 'products' && kind !== 'customers') {
      return err(400, 'VALIDATION_ERROR', 'kind is products or customers.');
    }
    const rows = (await this.options.imports?.adminList({ status, kind, q: query.get('q') })) ?? [];
    const canCancel = this.can(auth.account.role, 'imports.cancel');
    const page = this.page(
      rows.map((r) => ({ ...r, canCancel: r.canCancel && canCancel })),
      query,
    );
    if ('error' in page) return page.error;
    return ok(page);
  }

  async getImport(authorization: string | undefined, id: string) {
    const auth = this.guard(authorization, 'imports.view');
    if ('error' in auth) return auth.error;
    const detail = await this.options.imports?.adminGet(id);
    if (!detail) return err(404, 'NOT_FOUND', 'We couldn’t find that import.');
    return ok({
      ...detail,
      canCancel: detail.canCancel && this.can(auth.account.role, 'imports.cancel'),
    });
  }

  async cancelImport(
    authorization: string | undefined,
    id: string,
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.guard(authorization, 'imports.cancel');
    if ('error' in auth) return auth.error;
    const imports = this.options.imports;
    const current = await imports?.adminGet(id);
    if (!imports || !current) return err(404, 'NOT_FOUND', 'We couldn’t find that import.');
    const reason = this.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const stale = this.checkVersion(body?.expectedVersion, current.version);
    if (stale) return stale;
    if (!current.canCancel) {
      return err(409, 'NOT_CANCELLABLE', 'This import has already finished.');
    }
    const updated = await imports.adminCancel(id);
    this.audit(
      auth.account,
      'import.cancel',
      { type: 'import', id, label: `Import for ${current.store.name}` },
      { status: current.status },
      { status: updated?.status ?? 'cancelled' },
      reason.reason,
    );
    return ok(updated);
  }

  // ── R3 memberships (support, finance, super-admin) ────────────────────────

  /** Wired after construction (memberships need orders and earnings first). */
  setMemberships(memberships: MockMembershipServer) {
    this.options.memberships = memberships;
  }

  async getUserMemberships(authorization: string | undefined, userId: string) {
    const auth = this.guard(authorization, 'memberships.view');
    if ('error' in auth) return auth.error;
    if (!this.options.memberships) return err(404, 'NOT_FOUND', 'We couldn’t find that user.');
    const user = await this.options.auth.findUserById(userId);
    if (!user) return err(404, 'NOT_FOUND', 'We couldn’t find that user.');
    return ok(await this.options.memberships.adminUserMemberships(userId));
  }

  private async subscriptionDetail(role: AdminRole, id: string) {
    const detail = await this.options.memberships?.adminDetail(id);
    if (!detail) return null;
    return {
      ...detail,
      can: { cancel: detail.can.cancel && this.can(role, 'memberships.cancel') },
    };
  }

  async getSubscription(authorization: string | undefined, id: string) {
    const auth = this.guard(authorization, 'memberships.view');
    if ('error' in auth) return auth.error;
    const detail = await this.subscriptionDetail(auth.account.role, id);
    if (!detail) return err(404, 'NOT_FOUND', 'We couldn’t find that membership.');
    return ok(detail);
  }

  /** Cancel at period end or now. The fan sees the server's notice, never the reason. */
  async cancelSubscription(
    authorization: string | undefined,
    id: string,
    body: { reason?: unknown; expectedVersion?: unknown; when?: unknown },
  ) {
    const auth = this.guard(authorization, 'memberships.cancel');
    if ('error' in auth) return auth.error;
    const memberships = this.options.memberships;
    const current = await memberships?.adminDetail(id);
    if (!memberships || !current) return err(404, 'NOT_FOUND', 'We couldn’t find that membership.');
    const reason = this.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    if (body?.when !== 'period_end' && body?.when !== 'now') {
      return err(400, 'VALIDATION_ERROR', 'Choose when it ends: period_end or now.');
    }
    const stale = this.checkVersion(body?.expectedVersion, current.version);
    if (stale) return stale;
    if (!current.can.cancel) {
      return err(409, 'NOT_CANCELLABLE', 'This membership has already ended.');
    }
    await memberships.adminCancel(id, body.when);
    const updated = (await this.subscriptionDetail(auth.account.role, id))!;
    this.audit(
      auth.account,
      body.when === 'now' ? 'subscription.end' : 'subscription.cancel',
      {
        type: 'subscription',
        id,
        label: `${current.fan.name} → ${current.creator.name} (${current.tierName})`,
      },
      { status: current.status },
      { status: updated.status },
      reason.reason,
    );
    return ok(updated);
  }

  /** @internal shared with part-b.ts */
  page<T>(
    all: T[],
    query: Map<string, string>,
  ): Fail | { data: T[]; nextCursor: string | null; total: number } {
    const limit = Number(query.get('limit') ?? 25);
    if (!Number.isInteger(limit) || limit < 10 || limit > 100) {
      return { error: err(400, 'VALIDATION_ERROR', 'limit must be between 10 and 100.') };
    }
    const cursor = query.get('cursor');
    const offset = cursor ? decodeCursor(cursor) : 0;
    if (Number.isNaN(offset)) return { error: err(400, 'VALIDATION_ERROR', 'Invalid cursor.') };
    const next = offset + limit;
    return {
      data: all.slice(offset, next),
      nextCursor: next < all.length ? encodeCursor(next) : null,
      total: all.length,
    };
  }

  async listUsers(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.guard(authorization, 'users.view');
    if ('error' in auth) return auth.error;
    const page = this.page(this.filterUsers(await this.rows(), query), query);
    if ('error' in page) return page.error;
    return ok({ ...page, data: page.data.map((r) => this.summary(r)) });
  }

  /** @internal shared with part-b.ts */
  async findRow(id: string) {
    return (await this.rows()).find((r) => r.id === id);
  }

  async getUser(authorization: string | undefined, id: string) {
    const auth = this.guard(authorization, 'users.view');
    if ('error' in auth) return auth.error;
    const row = await this.findRow(id);
    if (!row) return err(404, 'NOT_FOUND', 'We couldn’t find that user.');
    return ok(await this.detail(row, auth.account.role));
  }

  async userAction(
    authorization: string | undefined,
    id: string,
    action: 'restrict' | 'suspend' | 'reinstate',
    body: { reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.guard(authorization, null);
    if ('error' in auth) return auth.error;
    const { account } = auth;
    const row = await this.findRow(id);
    if (!row) return err(404, 'NOT_FOUND', 'We couldn’t find that user.');
    const m = this.moderationOf(id);
    const needed: AdminPermission =
      action === 'reinstate'
        ? m.status === 'active'
          ? 'users.restrict'
          : STATUS_PERMISSION[m.status]
        : action === 'restrict'
          ? 'users.restrict'
          : 'users.suspend';
    if (!this.can(account.role, needed)) return this.forbidden(account.role);
    const reason = this.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    const stale = this.checkVersion(body.expectedVersion, m.version);
    if (stale) return stale;

    const next: AdminUserStatus =
      action === 'restrict' ? 'restricted' : action === 'suspend' ? 'suspended' : 'active';
    const allowed =
      (action === 'restrict' && m.status === 'active') ||
      (action === 'suspend' && m.status !== 'suspended') ||
      (action === 'reinstate' && m.status !== 'active');
    if (!allowed) {
      return err(409, 'INVALID_STATE', `This user is already ${m.status}.`);
    }
    const before = m.status;
    m.status = next;
    m.reason = next === 'active' ? null : reason.reason;
    m.version += 1;
    m.history.unshift({
      status: next,
      reason: reason.reason,
      by: this.actor(account),
      at: this.iso(),
    });
    if (next === 'suspended') await this.options.auth.revokeSessions(id);
    this.audit(
      account,
      `users.${action}`,
      { type: 'user', id, label: row.displayName ?? row.username ?? id },
      { status: before },
      { status: next },
      reason.reason,
    );
    return ok(await this.detail(row, account.role));
  }

  /** @internal Part B: restrict a user from a report (same rules and audit as the button). */
  async restrictBy(
    account: Account,
    id: string,
    reason: string,
  ): Promise<MockResult<never> | null> {
    const row = await this.findRow(id);
    if (!row) return err(404, 'NOT_FOUND', 'We couldn’t find that user.');
    const m = this.moderationOf(id);
    if (m.status !== 'active')
      return err(409, 'INVALID_STATE', `This user is already ${m.status}.`);
    m.status = 'restricted';
    m.reason = reason;
    m.version += 1;
    m.history.unshift({ status: 'restricted', reason, by: this.actor(account), at: this.iso() });
    this.audit(
      account,
      'users.restrict',
      { type: 'user', id, label: row.displayName ?? row.username ?? id },
      { status: 'active' },
      { status: 'restricted' },
      reason,
    );
    return null;
  }

  async reveal(
    authorization: string | undefined,
    id: string,
    body: { field?: unknown; reason?: unknown },
  ): Promise<MockResult<AdminRevealedValue>> {
    const auth = this.guard(authorization, null);
    if ('error' in auth) return auth.error;
    const { account } = auth;
    const field = body.field;
    if (field !== 'phone' && field !== 'email' && field !== 'bank_account') {
      return err(400, 'VALIDATION_ERROR', 'field is phone, email or bank_account.');
    }
    const permission: AdminPermission =
      field === 'bank_account' ? 'users.reveal_bank' : 'users.reveal_contact';
    if (!this.can(account.role, permission)) return this.forbidden(account.role);
    const reason = this.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    const row = await this.findRow(id);
    if (!row) return err(404, 'NOT_FOUND', 'We couldn’t find that user.');
    const value =
      field === 'phone' ? row.phone : field === 'email' ? row.email : row.bank?.accountNumber;
    if (!value) return err(404, 'NOT_FOUND', 'There is nothing to reveal.');
    // The audit entry names the field, never the value.
    this.audit(
      account,
      'users.reveal',
      { type: 'user', id, label: row.displayName ?? row.username ?? id },
      null,
      { field },
      reason.reason,
    );
    return ok({ field, value, expiresAt: this.iso(this.now() + REVEAL_TTL_MS) });
  }

  async search(authorization: string | undefined, q: string) {
    const auth = this.guard(authorization, 'users.view');
    if ('error' in auth) return auth.error;
    const text = q.trim().toLowerCase();
    if (text.length < 2) return err(400, 'VALIDATION_ERROR', 'Type at least 2 characters.');
    const results: AdminSearchResult[] = [];
    for (const r of await this.rows()) {
      if (!this.matches(r, text)) continue;
      const roleLabel = r.roles.includes('seller') ? 'Seller' : 'Buyer';
      const parts = [
        roleLabel,
        r.username ? `@${r.username}` : null,
        r.phone ? `•••• ${r.phone.slice(-4)}` : null,
      ];
      results.push({
        kind: 'user',
        id: r.id,
        opens: { section: 'users', id: r.id },
        label: r.displayName ?? r.username ?? r.id,
        detail: parts.filter(Boolean).join(' · '),
      });
      if (r.store && (r.store.slug.includes(text) || r.store.name.toLowerCase().includes(text))) {
        results.push({
          kind: 'store',
          id: r.id,
          opens: { section: 'users', id: r.id },
          label: r.store.name,
          detail: `Store · /${r.store.slug}`,
        });
      }
      if (results.length >= 10) break;
    }
    if (results.length < 10) results.push(...(await this.partB.searchExtra(text)));
    return ok({ data: results.slice(0, 10) });
  }

  // ── Flags ──────────────────────────────────────────────────────────────────

  private flagOf(key: string): AdminFlag | null {
    const def = FLAG_CATALOGUE.find((f) => f.key === key);
    const s = this.db.flags.get(key);
    if (!def || !s) return null;
    return { ...def, ...s };
  }

  async listFlags(authorization: string | undefined) {
    const auth = this.guard(authorization, 'flags.view');
    if ('error' in auth) return auth.error;
    return ok({ data: FLAG_CATALOGUE.map((f) => this.flagOf(f.key)!), nextCursor: null });
  }

  async updateFlag(
    authorization: string | undefined,
    key: string,
    body: { enabled?: unknown; reason?: unknown; expectedVersion?: unknown },
  ) {
    const auth = this.guard(authorization, 'flags.edit');
    if ('error' in auth) return auth.error;
    const s = this.db.flags.get(key);
    if (!s) return err(404, 'NOT_FOUND', 'We couldn’t find that flag.');
    if (typeof body.enabled !== 'boolean')
      return err(400, 'VALIDATION_ERROR', 'enabled is required.');
    const reason = this.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    const stale = this.checkVersion(body.expectedVersion, s.version);
    if (stale) return stale;
    const before = s.enabled;
    Object.assign(s, {
      enabled: body.enabled,
      updatedAt: this.iso(),
      updatedBy: this.actor(auth.account),
      version: s.version + 1,
    });
    this.audit(
      auth.account,
      'flags.update',
      { type: 'flag', id: key, label: this.flagOf(key)!.name },
      { enabled: before },
      { enabled: body.enabled },
      reason.reason,
    );
    return ok(this.flagOf(key)!);
  }

  // ── Kill switches ─────────────────────────────────────────────────────────

  private async switchOf(key: KillSwitchKey): Promise<KillSwitch> {
    const def = KILL_SWITCH_CATALOGUE.find((s) => s.key === key)!;
    const s = this.db.switches.get(key)!;
    // Payouts: the earnings server holds the truth (Dev settings can flip it too).
    const switchedOff =
      key === 'payouts' && this.options.earnings
        ? await this.options.earnings.payoutsDisabled()
        : s.switchedOff;
    return { ...def, ...s, switchedOff };
  }

  async listKillSwitches(authorization: string | undefined) {
    const auth = this.guard(authorization, 'kill_switches.view');
    if ('error' in auth) return auth.error;
    const data = await Promise.all(KILL_SWITCH_CATALOGUE.map((s) => this.switchOf(s.key)));
    return ok({ data, nextCursor: null });
  }

  async setKillSwitch(
    authorization: string | undefined,
    key: string,
    body: { switchedOff?: unknown; reason?: unknown; expectedVersion?: unknown },
  ) {
    const def = KILL_SWITCH_CATALOGUE.find((s) => s.key === key);
    const auth = this.guard(
      authorization,
      def ? (`kill_switches.${def.key}` as AdminPermission) : 'kill_switches.view',
    );
    if ('error' in auth) return auth.error;
    if (!def) return err(404, 'NOT_FOUND', 'We couldn’t find that switch.');
    if (typeof body.switchedOff !== 'boolean') {
      return err(400, 'VALIDATION_ERROR', 'switchedOff is required.');
    }
    const reason = this.checkReason(body.reason);
    if ('error' in reason) return reason.error;
    const s = this.db.switches.get(def.key)!;
    const stale = this.checkVersion(body.expectedVersion, s.version);
    if (stale) return stale;
    const before = (await this.switchOf(def.key)).switchedOff;
    Object.assign(s, {
      switchedOff: body.switchedOff,
      changedAt: this.iso(),
      changedBy: this.actor(auth.account),
      reason: reason.reason,
      version: s.version + 1,
    });
    if (def.key === 'payouts') await this.options.earnings?.setPayoutsDisabled(body.switchedOff);
    this.audit(
      auth.account,
      'kill_switches.set',
      { type: 'kill_switch', id: def.key, label: def.name },
      { switchedOff: before },
      { switchedOff: body.switchedOff },
      reason.reason,
    );
    return ok(await this.switchOf(def.key));
  }

  // ── Audit log and exports ─────────────────────────────────────────────────

  private filterAudit(account: Account, query: Map<string, string>) {
    const all = this.can(account.role, 'audit.view_all');
    const actorId = all ? query.get('actorId') : account.id;
    const action = query.get('action');
    const targetType = query.get('targetType');
    const targetId = query.get('targetId');
    const from = query.get('from');
    const to = query.get('to');
    const out = this.db.audit.filter(
      (e) =>
        (!actorId || e.actor.id === actorId) &&
        (!action || e.action === action) &&
        (!targetType || e.target.type === targetType) &&
        (!targetId || e.target.id === targetId) &&
        (!from || e.at.slice(0, 10) >= from) &&
        (!to || e.at.slice(0, 10) <= to),
    );
    return query.get('sort') === 'at' ? [...out].reverse() : out;
  }

  async listAuditLog(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.guard(authorization, 'audit.view_own');
    if ('error' in auth) return auth.error;
    const page = this.page(this.filterAudit(auth.account, query), query);
    if ('error' in page) return page.error;
    return ok(page);
  }

  async createExport(
    authorization: string | undefined,
    body: { table?: unknown; filters?: unknown; columns?: unknown },
  ): Promise<MockResult<AdminExport>> {
    const auth = this.guard(authorization, 'exports.create');
    if ('error' in auth) return auth.error;
    const { account } = auth;
    const filters = (
      typeof body.filters === 'object' && body.filters ? body.filters : {}
    ) as Record<string, string>;
    const query = new Map(Object.entries(filters).filter(([k]) => k !== 'cursor' && k !== 'limit'));
    const columns = Array.isArray(body.columns) ? body.columns.map(String) : [];
    let header: string[];
    let lines: string[][];
    if (body.table === 'users') {
      if (!this.can(account.role, 'users.view')) return this.forbidden(account.role);
      const rows = this.filterUsers(await this.rows(), query)
        .slice(0, EXPORT_MAX_ROWS)
        .map((r) => this.summary(r));
      const cells: Record<string, (u: AdminUserSummary) => string> = {
        id: (u) => u.id,
        name: (u) => u.displayName ?? '',
        username: (u) => u.username ?? '',
        phone: (u) => u.phone?.masked ?? '',
        email: (u) => u.email?.masked ?? '',
        roles: (u) => u.roles.join(' '),
        status: (u) => u.status,
        store: (u) => u.store?.slug ?? '',
        joined: (u) => u.joinedAt,
        last_active: (u) => u.lastActiveAt ?? '',
        orders: (u) => String(u.ordersCount),
        sales: (u) => String(u.salesCount),
      };
      header = columns.filter((c) => c in cells);
      if (!header.length) header = Object.keys(cells);
      lines = rows.map((u) => header.map((c) => cells[c]!(u)));
    } else if (body.table === 'audit_log') {
      const rows = this.filterAudit(account, query).slice(0, EXPORT_MAX_ROWS);
      header = ['at', 'admin', 'role', 'action', 'target', 'before', 'after', 'reason'];
      lines = rows.map((e) => [
        e.at,
        e.actor.name,
        e.actor.role,
        e.action,
        `${e.target.type}:${e.target.id}`,
        e.before ? JSON.stringify(e.before) : '',
        e.after ? JSON.stringify(e.after) : '',
        e.reason ?? '',
      ]);
    } else if (
      body.table === 'moderation' ||
      body.table === 'reports' ||
      body.table === 'disputes'
    ) {
      const table = await this.partB.exportTable(account, body.table, query);
      if ('error' in table) return table.error;
      header = table.header;
      lines = table.lines.slice(0, EXPORT_MAX_ROWS);
    } else {
      return err(400, 'VALIDATION_ERROR', 'Unknown table.');
    }
    const csv = [header, ...lines].map((r) => r.map(csvCell).join(',')).join('\n');
    const fileName = `nexa-${String(body.table).replace('_', '-')}-${this.iso().slice(0, 10)}.csv`;
    this.audit(
      account,
      'exports.create',
      { type: 'export', id: fileName, label: fileName },
      null,
      { table: body.table, filters, rows: lines.length },
      null,
    );
    return ok({
      url: `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`,
      fileName,
      rowCount: lines.length,
      expiresAt: this.iso(this.now() + 5 * 60_000),
    });
  }
}

/** CSV cell, also defusing spreadsheet formulas (=, +, -, @ at the start). */
function csvCell(value: string) {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
