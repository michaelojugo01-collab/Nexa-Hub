import type {
  AdminActor,
  AdminAmbassador,
  AdminAmbassadorMonth,
  AdminReferralParty,
  AdminReferralReview,
  AdminReferralSignal,
  AffiliateBadge,
  AmbassadorDashboard,
  AmbassadorPeriod,
  AmbassadorPeriodStatus,
  AmbassadorSignup,
  AmbassadorCampus,
  Me,
  ReferralAttachResult,
  ReferralCodeLookup,
  ReferralEarning,
  ReferralEarningStatus,
  ReferralLeaderboard,
  ReferralPerson,
  ReferralProgramme,
  ReferralSource,
  ReferralStatus,
  ReferredPerson,
  ReferredPersonDetail,
  StatementFile,
} from '@nexa/api-contract';
import { site } from '@nexa/config/site';

import { PLATFORM_FEE_PERCENT } from '../orders/fees';

import { maskPhone, type MockAuthServer, type MockResult } from '../auth/server';
import type { MockComplianceServer } from '../compliance/server';
import type { MockEarningsServer } from '../earnings/server';
import { mockLog as logger } from '../log';
import type { MockNotificationServer } from '../notifications/server';
import type { MockOrderServer } from '../orders/server';
import type { MockPersistence } from '../persistence';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import { CAMPUSES, seedReferralFixtures } from './fixtures';
import {
  AMBASSADOR_BONUS_KOBO,
  AMBASSADOR_MIN_VERIFIED,
  AMBASSADOR_SECOND_APPROVAL_MONTH_KOBO,
  AMBASSADOR_SECOND_APPROVAL_ONE_KOBO,
  BURST_HOURS,
  BURST_SIGNUPS,
  CODE_CHANGE_DAYS,
  MONTH_KEY,
  OLD_CODE_DAYS,
  REFERRAL_ATTACH_WINDOW_DAYS,
  REFERRAL_CODE,
  REFERRAL_COMMISSION_PERCENT,
  RESERVED_CODES,
  REVIEW_FIRST_N,
  TOP_REFERRER_COUNT,
  ambassadorPay,
  monthEnd,
  monthKey,
  monthLabel,
  monthStart,
  naira,
  referralCommissionKobo,
  shiftMonth,
  R8_AGE_NOTE,
  R8_IDENTITY_NOTE,
} from './rules';

/**
 * Referrals, campus ambassadors and the referral leaderboard (R8, PROPOSED). The server
 * decides everything: who referred whom (once, within 7 days), what is reviewed, every
 * commission (out of Nexa's fee), its reversal on a refund, ambassador pay and its approval,
 * ranks and the badge. Money is recorded as entries in the earnings mock, so F7, the payout
 * run (tier limits, the 18+ rule) and the ledger (`referral_payable`) all see the same figures.
 */

const DAY = 86_400_000;
const HOUR = 3_600_000;

export type SignalKey = AdminReferralSignal['key'];

const SIGNAL: Record<SignalKey, { label: string; severity: AdminReferralSignal['severity'] }> = {
  shared_phone: { label: 'Same phone number as the referrer', severity: 'block' },
  shared_device: { label: 'Signed up on the referrer’s phone', severity: 'block' },
  shared_bank: { label: 'Added the referrer’s bank account', severity: 'block' },
  burst: {
    label: `${BURST_SIGNUPS}+ sign-ups from this code in ${BURST_HOURS} hours`,
    severity: 'warning',
  },
  device_cluster: { label: 'Several referred accounts on one phone', severity: 'warning' },
  self_purchase: { label: 'The referrer bought from this seller', severity: 'warning' },
  bank_cluster: { label: 'Same bank account as another referred seller', severity: 'warning' },
  first_hundred: { label: `One of the first ${REVIEW_FIRST_N} referrals`, severity: 'info' },
};

/** A fixture person who isn't a mock login (the referred sellers and other referrers). */
export type FixturePerson = {
  id: string;
  displayName: string;
  username: string;
  storeName: string | null;
  storeSlug: string | null;
  isSeller: boolean;
  phoneMasked: string;
  joinedAt: number;
};

export type ReferralRecord = {
  id: string;
  referrerId: string;
  referredId: string;
  code: string;
  source: ReferralSource;
  createdAt: number;
  deviceId: string | null;
  /** 1–100 for the first referrals programme-wide, then null. */
  position: number | null;
  signals: SignalKey[];
  review: 'none' | 'pending' | 'approved' | 'rejected';
  /** Blocked outright (same phone, device or bank account). */
  blocked: boolean;
  verifiedAt: number | null;
  decidedBy: AdminActor | null;
  decidedAt: number | null;
  reason: string | null;
  version: number;
};

type CommissionRecord = {
  id: string;
  referralId: string;
  referrerId: string;
  orderId: string | null;
  saleEntryId: string | null;
  amountKobo: number;
  basisLabel: string;
  createdAt: number;
  entryId: string;
  state: 'active' | 'reversed' | 'voided';
  /** Reversal, void and recovery entries tied to this commission. */
  extra: {
    entryId: string;
    kind: 'reversal' | 'void' | 'recovered' | 'returned';
    /** For a recovery: the refund it repays (the row is named after that referral). */
    recoveryId?: string;
  }[];
  /** Recoveries taken out of this commission (undone if it is reversed or voided). */
  recoveries: { recoveryId: string; amountKobo: number }[];
};

/** A refund after payout: taken from later referral earnings, never a debt (decision 3). */
type RecoveryRecord = {
  id: string;
  referrerId: string;
  referralId: string;
  commissionId: string;
  amountKobo: number;
  remainingKobo: number;
  createdAt: number;
};

type AmbassadorRecord = {
  userId: string;
  campusId: string;
  since: number;
  active: boolean;
  version: number;
};

type MonthSnapshotRow = {
  userId: string;
  campusId: string;
  signups: number;
  verified: number;
  base: number;
  bonus: number;
  total: number;
  entryId: string | null;
};

type MonthRecord = {
  month: string;
  approvals: { admin: AdminActor; at: number; reason: string }[];
  version: number;
  approvedAt: number | null;
  snapshot: MonthSnapshotRow[] | null;
};

type Db = {
  people: Record<string, FixturePerson>;
  codes: Record<
    string,
    { custom: string | null; changedAt: number | null; previous: { code: string; until: number }[] }
  >;
  referrals: Record<string, ReferralRecord>;
  commissions: Record<string, CommissionRecord>;
  recoveries: Record<string, RecoveryRecord>;
  optOut: Record<string, boolean>;
  ambassadors: Record<string, AmbassadorRecord>;
  months: Record<string, MonthRecord>;
  /** Fixture leaderboard counts for fixture people (real referrals are counted live). */
  board: { personId: string; month: string; count: number }[];
  devices: Record<string, string[]>;
  /** Referrals ever made, programme-wide (the first 100 are reviewed). */
  total: number;
  seq: number;
  seeded: boolean;
};

export type MockReferralServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  orders: MockOrderServer;
  earnings: MockEarningsServer;
  compliance: MockComplianceServer;
  notifications: MockNotificationServer;
  persistence: MockPersistence;
  /** R5: the delivery part of a physical order (never in the commission). */
  deliveryFeeKoboOf?: (orderId: string) => Promise<number>;
  /** Release-module flags as the server sees them (the badge is off with its flag). */
  flagOn: (flag: string) => boolean;
  /** Load the R8 demo history (app and shared mock server; tests opt in). */
  seed?: boolean;
};

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
const day = (ms: number) =>
  new Date(ms + HOUR).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

const fresh = (): Db => ({
  people: {},
  codes: {},
  referrals: {},
  commissions: {},
  recoveries: {},
  optOut: {},
  ambassadors: {},
  months: {},
  board: [],
  devices: {},
  total: 0,
  seq: 1,
  seeded: false,
});

const NEUTRAL_BLOCK =
  'This referral couldn’t be counted. See how referrals work in Help → Refer and earn.';

export class MockReferralServer {
  private db: Db = fresh();
  private loaded: Promise<void> | null = null;
  private reserved: (name: string, userId: string | null) => boolean = () => false;

  constructor(private readonly options: MockReferralServerOptions) {
    options.auth.onReset(() => this.reset());
    options.auth.onSignIn((userId, deviceId) => this.noteDevice(userId, deviceId));
    options.earnings.setR8PayeeLookup(async (userId) => {
      if (!options.flagOn('ambassadors')) return false;
      await this.ensureLoaded();
      return !!this.db.ambassadors[userId];
    });
    options.earnings.onEvent(async (e) => {
      // Decision 21: product, bundle, membership, physical and service sales earn; tips never do.
      if (e.type === 'sale' || e.type === 'other_sale') await this.onSale(e.entryId);
      if (e.type === 'sale_released') await this.onReleased(e.orderId);
      if (e.type === 'refund') await this.onRefund(e.orderId);
    });
    options.stores.setAffiliateBadgeLookup((ownerId) => this.badgeFor(ownerId));
  }

  now() {
    return this.options.earnings.now();
  }

  /** The admin's reserved names (F12 Part B) are refused as codes too. */
  setReservedLookup(lookup: (name: string, userId: string | null) => boolean) {
    this.reserved = lookup;
  }

  // ── State ─────────────────────────────────────────────────────────────────

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...fresh(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = fresh();
      })
      .then(async () => {
        if (this.options.seed && !this.db.seeded) {
          this.db.seeded = true;
          await seedReferralFixtures(this, this.options);
          await this.persist();
        }
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock referrals could not be saved'));
  }

  async reset() {
    this.db = fresh();
    this.loaded = null;
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  private iso(ms: number) {
    return new Date(ms).toISOString();
  }

  private async noteDevice(userId: string, deviceId: string | null) {
    if (!deviceId) return;
    await this.ensureLoaded();
    const list = (this.db.devices[userId] ??= []);
    if (!list.includes(deviceId)) {
      list.push(deviceId);
      await this.persist();
    }
  }

  // ── Fixtures (called by fixtures.ts while seeding) ────────────────────────

  /** @internal fixtures */
  seedPerson(p: FixturePerson) {
    this.db.people[p.id] = p;
  }

  /** @internal fixtures */
  seedReferral(
    r: Omit<ReferralRecord, 'id' | 'position' | 'version' | 'decidedBy' | 'decidedAt' | 'reason'> &
      Partial<Pick<ReferralRecord, 'decidedBy' | 'decidedAt' | 'reason'>>,
  ) {
    this.db.total += 1;
    const record: ReferralRecord = {
      decidedBy: null,
      decidedAt: null,
      reason: null,
      ...r,
      id: this.id('ref'),
      position: this.db.total <= REVIEW_FIRST_N ? this.db.total : null,
      version: 1,
    };
    this.db.referrals[record.id] = record;
    return record;
  }

  /** @internal fixtures: a commission on a past sale (amount from the rule). */
  async seedCommission(
    r: ReferralRecord,
    sale: { priceKobo: number; productTitle: string; at: number; completedAt: number },
  ) {
    return this.createCommission(r, {
      orderId: null,
      saleEntryId: null,
      priceKobo: sale.priceKobo,
      productTitle: sale.productTitle,
      createdAt: sale.at,
      availableAt: sale.completedAt,
      notify: false,
    });
  }

  /** @internal fixtures: a refund of a seeded commission (reversal or recovery). */
  async seedRefund(commissionId: string) {
    const c = this.db.commissions[commissionId];
    if (c) await this.refundCommission(c);
  }

  /** @internal fixtures */
  seedAmbassador(a: AmbassadorRecord) {
    this.db.ambassadors[a.userId] = a;
  }

  /** @internal fixtures */
  seedBoard(rows: Db['board']) {
    this.db.board.push(...rows);
  }

  /** @internal fixtures */
  seedOptOut(userId: string) {
    this.db.optOut[userId] = true;
  }

  /** @internal fixtures */
  seedDevice(userId: string, deviceId: string) {
    const list = (this.db.devices[userId] ??= []);
    if (!list.includes(deviceId)) list.push(deviceId);
  }

  /** @internal fixtures: approve a past month as if two admins had. */
  async seedApprovedMonth(month: string, admin: AdminActor, paidAt: number | null) {
    const m = this.monthRecord(month);
    m.approvals.push({ admin, at: monthEnd(month) + DAY, reason: 'Monthly ambassador pay check' });
    await this.payMonth(m);
    if (paidAt) {
      for (const row of m.snapshot ?? []) {
        if (row.entryId) {
          await this.options.earnings.addPaidFixturePayout(row.userId, [row.entryId], paidAt);
        }
      }
    }
  }

  /** @internal fixtures */
  commissionsOf(referralId: string) {
    return Object.values(this.db.commissions).filter((c) => c.referralId === referralId);
  }

  // ── People and codes ──────────────────────────────────────────────────────

  private async userOrPerson(id: string) {
    const user = await this.options.auth.findUserById(id);
    if (user) {
      const store = await this.options.stores.findStoreRecordByOwner(id);
      return {
        id,
        displayName: user.displayName ?? user.username ?? 'Nexa member',
        username: user.username ?? '',
        avatarUrl: user.avatarUrl ?? null,
        storeName: store?.name ?? null,
        storeSlug: store?.slug ?? null,
        isSeller: user.roles.includes('seller'),
        phoneMasked: maskPhone(user.phone ?? ''),
        joinedAt: Date.parse(user.createdAt),
        real: true,
      };
    }
    const p = this.db.people[id];
    if (!p) return null;
    return { ...p, avatarUrl: null, real: false };
  }

  private publicPerson(p: {
    displayName: string;
    username: string;
    avatarUrl: string | null;
  }): ReferralPerson {
    return { displayName: p.displayName, username: p.username, avatarUrl: p.avatarUrl };
  }

  /** Decision 9: the default code is the username in capitals. */
  private defaultCode(user: Me) {
    const base = (user.username ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return base.length >= 4
      ? base.slice(0, 20)
      : `NEXA${user.id
          .replace(/[^a-z0-9]/gi, '')
          .slice(-6)
          .toUpperCase()}`;
  }

  private codeOf(user: Me) {
    return this.db.codes[user.id]?.custom ?? this.defaultCode(user);
  }

  /** Who owns a code now: a current code, or an old one within 90 days. */
  private async ownerOfCode(raw: string): Promise<string | null> {
    const code = raw.trim().toUpperCase();
    if (!REFERRAL_CODE.test(code)) return null;
    for (const [userId, c] of Object.entries(this.db.codes)) {
      if (c.custom === code) return userId;
      if (c.previous.some((p) => p.code === code && p.until > this.now())) return userId;
    }
    for (const user of await this.options.auth.allUsers()) {
      if (!this.db.codes[user.id]?.custom && this.defaultCode(user) === code) return user.id;
    }
    // Shared store links already carry `?ref=<store link>`: a store's link name is its owner's.
    const stores = await this.options.stores.allStoreRecords();
    const store = stores.find((s) => s.slug.toUpperCase().replace(/[^A-Z0-9]/g, '') === code);
    return store?.ownerId ?? null;
  }

  private link(code: string, source: 'referral' | 'ambassador' = 'referral', campaign?: string) {
    const params = new URLSearchParams({ ref: code, utm_source: source });
    if (campaign) params.set('utm_campaign', campaign);
    return `https://${site.domain}/?${params.toString()}`;
  }

  // ── Derived state ─────────────────────────────────────────────────────────

  /** Verification and bank checks the real backend runs on events; the mock runs them on read. */
  private async refresh() {
    const o = this.options;
    let changed = false;
    for (const r of Object.values(this.db.referrals)) {
      if (r.blocked || r.review === 'rejected' || this.db.people[r.referredId]) continue;
      if (!(await o.auth.findUserById(r.referredId))) continue;
      if (!r.verifiedAt) {
        const store = await o.stores.findStoreRecordByOwner(r.referredId);
        const listed = store ? (await o.products.liveCountOf(store.slug)) > 0 : false;
        if (listed || (await o.orders.hasPaidOrder(r.referredId))) {
          r.verifiedAt = this.now();
          changed = true;
          const who = await this.userOrPerson(r.referredId);
          await o.notifications.publish({
            event: 'referral_verified',
            userId: r.referrerId,
            target: { type: 'referrals', id: null },
            senderName: who?.displayName.split(' ')[0],
          });
        }
      }
      if (await o.earnings.sameBankAccount(r.referrerId, r.referredId)) {
        await this.block(r, 'shared_bank');
        changed = true;
        continue;
      }
      if (!r.signals.includes('bank_cluster')) {
        const others = Object.values(this.db.referrals).filter(
          (x) => x.referrerId === r.referrerId && x.id !== r.id && !x.blocked,
        );
        for (const x of others) {
          if (await o.earnings.sameBankAccount(x.referredId, r.referredId)) {
            await this.flag(r, 'bank_cluster');
            changed = true;
            break;
          }
        }
      }
    }
    if (changed) await this.persist();
  }

  private held(r: ReferralRecord) {
    return r.review === 'pending';
  }

  private counts(r: ReferralRecord) {
    return !r.blocked && r.review !== 'rejected';
  }

  private async statusOf(r: ReferralRecord): Promise<ReferralStatus> {
    if (!this.counts(r)) return 'not_counted';
    if (r.review === 'pending') return 'under_review';
    if ((await this.completedSales(r)) > 0) return 'selling';
    return r.verifiedAt ? 'verified' : 'signed_up';
  }

  /** Completed sales = commissions whose sale finished its hold, not refunded. */
  private async completedSales(r: ReferralRecord) {
    let n = 0;
    for (const c of this.commissionsOf(r.id)) {
      if (c.state !== 'active') continue;
      const e = await this.options.earnings.r8Entry(c.entryId);
      if (e && (e.status === 'available' || e.status === 'paid')) n++;
    }
    return n;
  }

  private static STATUS_LABEL: Record<ReferralStatus, string> = {
    signed_up: 'Signed up',
    verified: 'Verified',
    selling: 'Selling',
    under_review: 'Under review',
    not_counted: 'Couldn’t be counted',
  };

  // ── Money (into the earnings mock) ────────────────────────────────────────

  private async createCommission(
    r: ReferralRecord,
    sale: {
      orderId: string | null;
      saleEntryId: string | null;
      priceKobo: number;
      productTitle: string;
      createdAt?: number;
      availableAt: number;
      /** A physical order: pending with no date until the buyer confirms. */
      heldUntilConfirmed?: boolean;
      /** What it was, for the explanation line (default "sale"). */
      what?: string;
      notify: boolean;
    },
  ) {
    const amount = referralCommissionKobo(sale.priceKobo);
    if (amount <= 0) return null;
    const percentPart = Math.round((sale.priceKobo * PLATFORM_FEE_PERCENT) / 100);
    const who = await this.userOrPerson(r.referredId);
    const basisLabel = `${REFERRAL_COMMISSION_PERCENT}% of Nexa’s ${naira(percentPart)} fee on a ${naira(sale.priceKobo)} ${sale.what ?? 'sale'}`;
    const entryId = await this.options.earnings.addR8Entry({
      userId: r.referrerId,
      type: 'referral',
      amountKobo: amount,
      availableAt: sale.availableAt,
      onHold: this.held(r),
      heldUntilConfirmed: sale.heldUntilConfirmed,
      note: `${who?.storeName ?? who?.displayName ?? 'Referred seller'}: ${sale.productTitle}`,
      r8: { kind: 'commission', referralId: r.id, commissionId: null },
      createdAt: sale.createdAt,
    });
    const c: CommissionRecord = {
      id: this.id('rcm'),
      referralId: r.id,
      referrerId: r.referrerId,
      orderId: sale.orderId,
      saleEntryId: sale.saleEntryId,
      amountKobo: amount,
      basisLabel,
      createdAt: sale.createdAt ?? this.now(),
      entryId,
      state: 'active',
      extra: [],
      recoveries: [],
    };
    this.db.commissions[c.id] = c;
    await this.applyRecoveries(c, r, sale.availableAt, sale.createdAt, sale.heldUntilConfirmed);
    if (sale.notify) {
      await this.options.notifications.publish({
        event: 'referral_earning',
        userId: r.referrerId,
        target: { type: 'referrals', id: null },
        amountKobo: amount,
      });
    }
    return c;
  }

  /** Take what a refund-after-payout left owing out of this new commission. */
  private async applyRecoveries(
    c: CommissionRecord,
    r: ReferralRecord,
    availableAt: number,
    createdAt?: number,
    heldUntilConfirmed?: boolean,
  ) {
    let room = c.amountKobo;
    const owed = Object.values(this.db.recoveries)
      .filter((x) => x.referrerId === c.referrerId && x.remainingKobo > 0)
      .sort((a, b) => a.createdAt - b.createdAt);
    for (const rec of owed) {
      if (room <= 0) break;
      const take = Math.min(rec.remainingKobo, room);
      const entryId = await this.options.earnings.addR8Entry({
        userId: c.referrerId,
        type: 'referral',
        amountKobo: -take,
        availableAt,
        onHold: this.held(r),
        heldUntilConfirmed,
        note: 'Taken back: an earlier referral earning was refunded after it was paid',
        r8: { kind: 'recovered', referralId: r.id, commissionId: c.id },
        createdAt,
      });
      rec.remainingKobo -= take;
      room -= take;
      c.extra.push({ entryId, kind: 'recovered', recoveryId: rec.id });
      c.recoveries.push({ recoveryId: rec.id, amountKobo: take });
    }
  }

  /** Recoveries this commission paid are owed again (it was refunded or voided). */
  private async returnRecoveries(c: CommissionRecord, availableAt: number) {
    for (const taken of c.recoveries) {
      const rec = this.db.recoveries[taken.recoveryId];
      if (!rec) continue;
      const entryId = await this.options.earnings.addR8Entry({
        userId: c.referrerId,
        type: 'referral',
        amountKobo: taken.amountKobo,
        availableAt,
        onHold: false,
        note: 'Put back: the earning it was taken from was refunded',
        r8: { kind: 'recovered', referralId: c.referralId, commissionId: c.id },
      });
      c.extra.push({ entryId, kind: 'returned' });
      rec.remainingKobo += taken.amountKobo;
    }
    c.recoveries = [];
  }

  /** Decision 3: a refund reverses the commission; after payout it is recovered later. */
  private async refundCommission(c: CommissionRecord) {
    if (c.state !== 'active') return;
    const e = await this.options.earnings.r8Entry(c.entryId);
    if (!e) return;
    const r = this.db.referrals[c.referralId];
    if (e.status === 'paid') {
      const rec: RecoveryRecord = {
        id: this.id('rrc'),
        referrerId: c.referrerId,
        referralId: c.referralId,
        commissionId: c.id,
        amountKobo: c.amountKobo,
        remainingKobo: c.amountKobo,
        createdAt: this.now(),
      };
      this.db.recoveries[rec.id] = rec;
    } else {
      const entryId = await this.options.earnings.addR8Entry({
        userId: c.referrerId,
        type: 'referral',
        amountKobo: -c.amountKobo,
        availableAt: e.availableAt,
        onHold: !!r && this.held(r),
        note: 'Reversed: the sale was refunded',
        r8: { kind: 'reversal', referralId: c.referralId, commissionId: c.id },
      });
      c.extra.push({ entryId, kind: 'reversal' });
    }
    await this.returnRecoveries(c, Math.max(this.now(), e.availableAt));
    c.state = 'reversed';
  }

  /** A rejected or blocked referral never earns: unpaid commission is voided. */
  private async voidCommissions(r: ReferralRecord) {
    for (const c of this.commissionsOf(r.id)) {
      if (c.state !== 'active') continue;
      // Voided before the buyer confirmed: it and its void settle now, netting to zero.
      await this.releaseCommission(c);
      const e = await this.options.earnings.r8Entry(c.entryId);
      if (!e) continue;
      if (e.status === 'paid') {
        await this.refundCommission(c);
        continue;
      }
      for (const id of [c.entryId, ...c.extra.map((x) => x.entryId)]) {
        await this.options.earnings.setR8Hold(id, false);
      }
      const entryId = await this.options.earnings.addR8Entry({
        userId: c.referrerId,
        type: 'referral',
        amountKobo: -c.amountKobo,
        availableAt: e.availableAt,
        onHold: false,
        note: 'Not counted: the referral didn’t meet the programme terms',
        r8: { kind: 'void', referralId: r.id, commissionId: c.id },
      });
      c.extra.push({ entryId, kind: 'void' });
      await this.returnRecoveries(c, Math.max(this.now(), e.availableAt));
      c.state = 'voided';
    }
  }

  private async setHolds(r: ReferralRecord, hold: boolean) {
    for (const c of this.commissionsOf(r.id)) {
      if (c.state === 'voided') continue;
      for (const id of [
        c.entryId,
        ...c.extra.filter((x) => x.kind !== 'returned').map((x) => x.entryId),
      ]) {
        await this.options.earnings.setR8Hold(id, hold);
      }
    }
  }

  private async block(r: ReferralRecord, key: SignalKey, notify = true) {
    if (!r.signals.includes(key)) r.signals.push(key);
    if (r.blocked) return;
    r.blocked = true;
    r.reason = `Blocked automatically: ${SIGNAL[key].label.toLowerCase()}.`;
    r.decidedAt = this.now();
    r.version += 1;
    await this.voidCommissions(r);
    if (!notify) return;
    await this.options.notifications.publish({
      event: 'referral_rejected',
      userId: r.referrerId,
      target: { type: 'referrals', id: null },
    });
  }

  /** @internal fixtures: a referral blocked by a fraud check (no notification). */
  async seedBlock(r: ReferralRecord, key: SignalKey) {
    await this.block(r, key, false);
  }

  /** A risk signal sends a counted referral (back) to review; its commission is held. */
  private async flag(r: ReferralRecord, key: SignalKey) {
    if (!r.signals.includes(key)) r.signals.push(key);
    if (r.review === 'rejected' || r.blocked || r.review === 'pending') return;
    r.review = 'pending';
    r.version += 1;
    await this.setHolds(r, true);
  }

  // ── Events from other servers ─────────────────────────────────────────────

  /** A sale by a referred seller earns the referrer a pending commission. */
  private async onSale(saleEntryId: string) {
    await this.ensureLoaded();
    const sale = await this.options.earnings.saleFacts(saleEntryId);
    if (!sale) return;
    // R9: in escrow the buyer can still get it all back. The earnings mock calls again when the
    // money is released to the seller; only then does a service earn.
    if (sale.inEscrow) return;
    const r = Object.values(this.db.referrals).find((x) => x.referredId === sale.sellerId);
    if (!r || !this.counts(r)) return;
    // A service can be bought before its seller was referred and released after: it never earns.
    if (sale.createdAt < r.createdAt) return;
    if (sale.buyerId && sale.buyerId === r.referrerId) {
      // The referrer buying from their own referred seller: no commission, and a person looks.
      await this.flag(r, 'self_purchase');
      await this.persist();
      return;
    }
    const physical = sale.heldUntilConfirmed;
    // Nexa's fee is on the items, never on delivery, so neither is the commission.
    const delivery =
      physical && sale.orderId ? ((await this.options.deliveryFeeKoboOf?.(sale.orderId)) ?? 0) : 0;
    await this.createCommission(r, {
      orderId: sale.orderId,
      saleEntryId,
      priceKobo: sale.grossKobo - delivery,
      productTitle: sale.productTitle,
      availableAt: sale.availableAt,
      heldUntilConfirmed: physical,
      what: physical
        ? 'order (delivery not counted)'
        : sale.type === 'subscription'
          ? 'membership payment'
          : sale.service
            ? 'service'
            : 'sale',
      notify: true,
    });
    await this.persist();
  }

  /** The buyer confirmed (or the order is being refunded): the commission is no longer held. */
  private async onReleased(orderId: string) {
    await this.ensureLoaded();
    const c = Object.values(this.db.commissions).find((x) => x.orderId === orderId);
    if (c) await this.releaseCommission(c);
  }

  private async releaseCommission(c: CommissionRecord) {
    for (const id of [c.entryId, ...c.extra.map((x) => x.entryId)]) {
      await this.options.earnings.releaseR8(id);
    }
  }

  private async onRefund(orderId: string) {
    await this.ensureLoaded();
    const c = Object.values(this.db.commissions).find((x) => x.orderId === orderId);
    if (!c) return;
    await this.refundCommission(c);
    await this.persist();
  }

  // ── Attaching a referral ──────────────────────────────────────────────────

  /**
   * POST /v1/referrals/attach, and the sign-up code (PATCH /v1/me/onboarding). One referrer,
   * within 7 days of joining, never changed; self-referral is blocked with a neutral message.
   */
  async attachFor(
    userId: string,
    body: { code?: unknown; source?: unknown; deviceId?: unknown },
  ): Promise<MockResult<ReferralAttachResult>> {
    await this.ensureLoaded();
    const o = this.options;
    const user = await o.auth.findUserById(userId);
    if (!user) return err(401, 'UNAUTHENTICATED', 'Sign in again.');
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const source =
      (['link', 'web_ref', 'code_field'] as const).find((s) => s === body.source) ?? 'code_field';
    const deviceId = typeof body.deviceId === 'string' && body.deviceId ? body.deviceId : null;
    if (!code) return err(400, 'VALIDATION_ERROR', 'Enter a referral code.');
    if (Object.values(this.db.referrals).some((r) => r.referredId === userId)) {
      return err(
        409,
        'REFERRAL_ALREADY_SET',
        'Your account already has a referral. It can’t be changed.',
      );
    }
    const joined = Date.parse(user.createdAt);
    if (this.now() > joined + REFERRAL_ATTACH_WINDOW_DAYS * DAY) {
      return err(
        409,
        'REFERRAL_WINDOW_CLOSED',
        `Codes can be added within ${REFERRAL_ATTACH_WINDOW_DAYS} days of joining. This account joined on ${day(joined)}.`,
      );
    }
    const referrerId = await this.ownerOfCode(code);
    if (!referrerId) {
      return err(404, 'CODE_NOT_FOUND', 'We couldn’t find that code. Check it and try again.');
    }
    if (referrerId === userId) return err(409, 'SELF_REFERRAL_BLOCKED', NEUTRAL_BLOCK);
    const referrer = await this.userOrPerson(referrerId);
    if (deviceId) await this.noteDevice(userId, deviceId);
    const sameDevice = !!deviceId && (this.db.devices[referrerId] ?? []).includes(deviceId);
    const samePhone = !!user.phone && (await o.auth.findUserById(referrerId))?.phone === user.phone;

    const record = this.seedReferral({
      referrerId,
      referredId: userId,
      code,
      source,
      createdAt: this.now(),
      deviceId,
      signals: [],
      review: 'none',
      blocked: false,
      verifiedAt: null,
    });
    if (sameDevice || samePhone) {
      await this.block(record, samePhone ? 'shared_phone' : 'shared_device');
      await this.persist();
      return err(409, 'SELF_REFERRAL_BLOCKED', NEUTRAL_BLOCK);
    }
    const recent = Object.values(this.db.referrals).filter(
      (r) => r.referrerId === referrerId && r.createdAt > this.now() - BURST_HOURS * HOUR,
    );
    if (recent.length >= BURST_SIGNUPS) record.signals.push('burst');
    if (
      deviceId &&
      Object.values(this.db.referrals).some(
        (r) => r.id !== record.id && r.referrerId === referrerId && r.deviceId === deviceId,
      )
    ) {
      record.signals.push('device_cluster');
    }
    if (record.position !== null) record.signals.push('first_hundred');
    const review =
      record.position !== null || record.signals.some((s) => SIGNAL[s].severity === 'warning');
    record.review = review ? 'pending' : 'none';
    await o.notifications.publish({
      event: 'referral_signed_up',
      userId: referrerId,
      target: { type: 'referrals', id: null },
      senderName: (user.displayName ?? user.username ?? 'Someone').split(' ')[0],
    });
    await this.persist();
    const name = referrer?.displayName ?? 'a Nexa member';
    return ok({
      status: review ? 'under_review' : 'counted',
      referredBy: this.publicPerson(
        referrer ?? { displayName: name, username: '', avatarUrl: null },
      ),
      message: `You were referred by ${name}.`,
    });
  }

  async attach(authorization: string | undefined, body: Record<string, unknown>) {
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    return this.attachFor(user.id, {
      ...body,
      deviceId: body.deviceId ?? this.options.auth.deviceOf(authorization),
    });
  }

  /** For the setup checklist's "Invite a seller": someone joined with this person's code. */
  async hasReferred(userId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.referrals).some((r) => r.referrerId === userId && !r.blocked);
  }

  /** GET /v1/referrals/codes/{code} (public): whose code it is ("Referred by …"). */
  async lookup(raw: string): Promise<MockResult<ReferralCodeLookup>> {
    await this.ensureLoaded();
    const owner = await this.ownerOfCode(raw);
    const person = owner ? await this.userOrPerson(owner) : null;
    if (!person)
      return err(404, 'CODE_NOT_FOUND', 'We couldn’t find that code. Check it and try again.');
    return ok({ code: raw.trim().toUpperCase(), referrer: this.publicPerson(person) });
  }

  // ── Refer and earn ────────────────────────────────────────────────────────

  private async signedIn(authorization: string | undefined) {
    await this.ensureLoaded();
    const r = await this.options.auth.resolveUser(authorization);
    if (r.error) return r;
    await this.noteDevice(r.user.id, this.options.auth.deviceOf(authorization));
    await this.refresh();
    return r;
  }

  /** Verified but not 18 yet, or (R7-1) a student who told us so: identity won't unlock pay. */
  private async keptUntil18(userId: string) {
    return (
      (await this.options.compliance.tierOf(userId)) >= 1 ||
      (await this.options.earnings.isMinor(userId))
    );
  }

  private async payNote(user: Me): Promise<Pick<ReferralProgramme, 'payNote' | 'payNoteAction'>> {
    const none = { payNote: null, payNoteAction: null };
    // Shown once there is R8 money, or to an ambassador before their first month is paid.
    const mine = await this.options.earnings.r8EntriesOf(user.id);
    if (mine.length === 0 && !this.db.ambassadors[user.id]?.active) return none;
    if (await this.options.compliance.isVerifiedAdult(user.id)) return none;
    return (await this.keptUntil18(user.id))
      ? { payNote: R8_AGE_NOTE, payNoteAction: null }
      : { payNote: R8_IDENTITY_NOTE, payNoteAction: 'verify' };
  }

  private async programme(user: Me): Promise<ReferralProgramme> {
    const o = this.options;
    const code = this.codeOf(user);
    const link = this.link(code);
    const entries = await o.earnings.r8EntriesOf(user.id, 'referral');
    const sum = (f: (s: string) => boolean) =>
      entries.filter((e) => f(e.status)).reduce((t, e) => t + e.amountKobo, 0);
    const codes = this.db.codes[user.id];
    const nextChangeAt = codes?.changedAt ? codes.changedAt + CODE_CHANGE_DAYS * DAY : null;
    const mine = Object.values(this.db.referrals).find((r) => r.referredId === user.id);
    const referrer = mine ? await this.userOrPerson(mine.referrerId) : null;
    const joined = Date.parse(user.createdAt);
    const closesAt = joined + REFERRAL_ATTACH_WINDOW_DAYS * DAY;
    const reviewing = Object.values(this.db.referrals).some(
      (r) => r.referrerId === user.id && r.review === 'pending' && !r.blocked,
    );
    return {
      code,
      link,
      headline: `Earn ${REFERRAL_COMMISSION_PERCENT}% of Nexa’s fee on every sale by sellers you bring to Nexa.`,
      shareMessage: `I sell on Nexa Hub. Open your own store free with my code ${code}: ${link}`,
      totals: {
        earned: money(sum(() => true)),
        pending: money(sum((s) => s === 'pending' || s === 'on_hold')),
        available: money(sum((s) => s === 'available')),
        paid: money(sum((s) => s === 'paid')),
      },
      terms: {
        accepted: await this.termsAccepted(user.id),
        document: await o.compliance.documentSummary('referral_terms', user.id),
      },
      customCode: {
        canChange: !nextChangeAt || nextChangeAt <= this.now(),
        nextChangeAt: nextChangeAt && nextChangeAt > this.now() ? this.iso(nextChangeAt) : null,
        rules: `4–20 letters and numbers. You can change it once every ${CODE_CHANGE_DAYS} days; your old code keeps working for ${OLD_CODE_DAYS} days.`,
      },
      referredBy: referrer && mine && this.counts(mine) ? this.publicPerson(referrer) : null,
      attach: {
        open: !mine && this.now() <= closesAt,
        closesAt: !mine && this.now() <= closesAt ? this.iso(closesAt) : null,
      },
      leaderboardOptOut: !!this.db.optOut[user.id],
      isAmbassador: !!this.db.ambassadors[user.id]?.active,
      reviewNote: reviewing
        ? 'Some referrals are being checked. Their earnings show as “Under review” until they’re approved.'
        : null,
      ...(await this.payNote(user)),
    };
  }

  private async termsAccepted(userId: string) {
    const d = await this.options.compliance.documentSummary('referral_terms', userId);
    return d.acceptedVersion === d.version;
  }

  async getProgramme(authorization: string | undefined): Promise<MockResult<ReferralProgramme>> {
    const { user, error } = await this.signedIn(authorization);
    if (error) return error;
    return ok(await this.programme(user));
  }

  /** PUT /v1/referrals/me/code: a custom code (decision 8). */
  async setCode(authorization: string | undefined, body: { code?: unknown }) {
    const { user, error } = await this.signedIn(authorization);
    if (error) return error;
    if (!(await this.termsAccepted(user.id))) {
      return err(403, 'PROGRAMME_TERMS_REQUIRED', 'Accept the referral programme terms first.');
    }
    const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!REFERRAL_CODE.test(code)) {
      return err(400, 'VALIDATION_ERROR', 'Use 4–20 letters and numbers, no spaces.');
    }
    const current = this.codeOf(user);
    if (code === current) return ok(await this.programme(user));
    const c = (this.db.codes[user.id] ??= { custom: null, changedAt: null, previous: [] });
    if (c.changedAt && c.changedAt + CODE_CHANGE_DAYS * DAY > this.now()) {
      return err(
        409,
        'CODE_CHANGE_TOO_SOON',
        `You can change your code again on ${day(c.changedAt + CODE_CHANGE_DAYS * DAY)}.`,
      );
    }
    if (RESERVED_CODES.includes(code) || this.reserved(code.toLowerCase(), user.id)) {
      return err(409, 'CODE_RESERVED', 'That code can’t be used. Try another one.');
    }
    const owner = await this.ownerOfCode(code);
    if (
      (owner && owner !== user.id) ||
      ((await this.options.auth.isUsernameTaken(code.toLowerCase())) &&
        code.toLowerCase() !== user.username)
    ) {
      return err(409, 'CODE_TAKEN', 'That code is taken. Try another one.');
    }
    c.previous = [
      ...c.previous.filter((p) => p.until > this.now()),
      { code: current, until: this.now() + OLD_CODE_DAYS * DAY },
    ];
    c.custom = code;
    c.changedAt = this.now();
    await this.persist();
    return ok(await this.programme(user));
  }

  /** PATCH /v1/referrals/settings */
  async updateSettings(authorization: string | undefined, body: { leaderboardOptOut?: unknown }) {
    const { user, error } = await this.signedIn(authorization);
    if (error) return error;
    if (body?.leaderboardOptOut !== undefined) {
      if (typeof body.leaderboardOptOut !== 'boolean') {
        return err(400, 'VALIDATION_ERROR', 'leaderboardOptOut is true or false.');
      }
      this.db.optOut[user.id] = body.leaderboardOptOut;
      await this.persist();
    }
    return ok(await this.programme(user));
  }

  private async personView(r: ReferralRecord): Promise<ReferredPerson> {
    const p = await this.userOrPerson(r.referredId);
    const status = await this.statusOf(r);
    const total = await this.referralTotal(r);
    return {
      id: r.id,
      displayName: p?.displayName ?? 'Nexa member',
      storeName: p?.storeName ?? null,
      status,
      statusLabel: MockReferralServer.STATUS_LABEL[status],
      salesCount: await this.completedSales(r),
      commission: money(total),
      joinedAt: this.iso(r.createdAt),
    };
  }

  private async referralTotal(r: ReferralRecord) {
    let total = 0;
    for (const c of this.commissionsOf(r.id)) {
      for (const id of [c.entryId, ...c.extra.map((x) => x.entryId)]) {
        total += (await this.options.earnings.r8Entry(id))?.amountKobo ?? 0;
      }
    }
    return total;
  }

  private page<T>(all: T[], query: { cursor?: string; limit?: string }) {
    const start = Math.max(0, Number(query.cursor ?? 0) || 0);
    const limit = Math.min(50, Math.max(1, Number(query.limit ?? 20) || 20));
    return {
      data: all.slice(start, start + limit),
      nextCursor: start + limit < all.length ? String(start + limit) : null,
    };
  }

  async listReferred(
    authorization: string | undefined,
    query: { cursor?: string; limit?: string },
  ) {
    const { user, error } = await this.signedIn(authorization);
    if (error) return error;
    const mine = Object.values(this.db.referrals)
      .filter((r) => r.referrerId === user.id)
      .sort((a, b) => b.createdAt - a.createdAt);
    const { data, nextCursor } = this.page(mine, query);
    return ok({ data: await Promise.all(data.map((r) => this.personView(r))), nextCursor });
  }

  async getReferred(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<ReferredPersonDetail>> {
    const { user, error } = await this.signedIn(authorization);
    if (error) return error;
    const r = this.db.referrals[id];
    if (!r || r.referrerId !== user.id)
      return err(404, 'NOT_FOUND', 'We couldn’t find that referral.');
    const firstSale = await this.firstCompletedSaleAt(r);
    const p = await this.userOrPerson(r.referredId);
    return ok({
      person: await this.personView(r),
      steps: [
        { key: 'signed_up', label: 'Joined Nexa', done: true, at: this.iso(r.createdAt) },
        {
          key: 'verified',
          label: p?.isSeller ? 'Listed a product' : 'Listed a product or made a purchase',
          done: !!r.verifiedAt,
          at: r.verifiedAt ? this.iso(r.verifiedAt) : null,
        },
        {
          key: 'first_sale',
          label: 'First completed sale',
          done: !!firstSale,
          at: firstSale ? this.iso(firstSale) : null,
        },
      ],
      note: !this.counts(r)
        ? 'This referral couldn’t be counted, so it doesn’t earn.'
        : r.review === 'pending'
          ? 'We’re checking this referral. Its earnings show once it’s approved.'
          : null,
    });
  }

  private async firstCompletedSaleAt(r: ReferralRecord) {
    let first: number | null = null;
    for (const c of this.commissionsOf(r.id)) {
      if (c.state !== 'active') continue;
      const e = await this.options.earnings.r8Entry(c.entryId);
      if (e && (e.status === 'available' || e.status === 'paid')) {
        first = first === null ? e.availableAt : Math.min(first, e.availableAt);
      }
    }
    return first;
  }

  private static EARNING_LABEL: Record<ReferralEarningStatus, string> = {
    held: 'Under review',
    pending: 'Pending',
    available: 'Available',
    paid: 'Paid',
    reversed: 'Reversed',
    recovered: 'Taken back',
    voided: 'Not counted',
  };

  async listEarnings(
    authorization: string | undefined,
    query: { cursor?: string; limit?: string; referredId?: string },
  ) {
    const { user, error } = await this.signedIn(authorization);
    if (error) return error;
    const rows: (ReferralEarning & { sortAt: number })[] = [];
    const nameOf = async (referralId: string) => {
      const r = this.db.referrals[referralId];
      const p = r ? await this.userOrPerson(r.referredId) : null;
      return p?.storeName ?? p?.displayName ?? 'Referred seller';
    };
    for (const c of Object.values(this.db.commissions)) {
      if (c.referrerId !== user.id) continue;
      if (query.referredId && c.referralId !== query.referredId) continue;
      const name = await nameOf(c.referralId);
      const e = await this.options.earnings.r8Entry(c.entryId);
      if (!e) continue;
      const own: ReferralEarningStatus =
        c.state === 'voided'
          ? 'voided'
          : e.status === 'on_hold'
            ? 'held'
            : (e.status as 'pending' | 'available' | 'paid');
      rows.push({
        id: c.entryId,
        referredId: c.referralId,
        referredName: name,
        status: own,
        statusLabel: MockReferralServer.EARNING_LABEL[own],
        amount: money(c.amountKobo),
        basisLabel: c.basisLabel,
        createdAt: this.iso(e.createdAt),
        availableAt: e.heldUntilConfirmed ? null : this.iso(e.availableAt),
        payoutId: e.payoutId,
        note: null,
        sortAt: e.createdAt,
      });
      for (const x of c.extra) {
        const xe = await this.options.earnings.r8Entry(x.entryId);
        if (!xe) continue;
        const status: ReferralEarningStatus =
          x.kind === 'reversal' ? 'reversed' : x.kind === 'void' ? 'voided' : 'recovered';
        const repays = x.recoveryId ? this.db.recoveries[x.recoveryId] : undefined;
        rows.push({
          id: x.entryId,
          referredId: c.referralId,
          referredName: repays ? await nameOf(repays.referralId) : name,
          status,
          statusLabel:
            x.kind === 'returned' ? 'Put back' : MockReferralServer.EARNING_LABEL[status],
          amount: money(xe.amountKobo),
          basisLabel:
            x.kind === 'reversal'
              ? 'The sale was refunded before payout'
              : x.kind === 'void'
                ? 'The referral didn’t meet the programme terms'
                : x.kind === 'returned'
                  ? 'The earning it came from was refunded'
                  : repays
                    ? `A refund after an earlier payout, taken from ${name}’s earning`
                    : 'A refund after an earlier payout',
          createdAt: this.iso(xe.createdAt),
          availableAt: xe.heldUntilConfirmed ? null : this.iso(xe.availableAt),
          payoutId: xe.payoutId,
          note: null,
          sortAt: xe.createdAt,
        });
      }
    }
    for (const rec of Object.values(this.db.recoveries)) {
      if (rec.referrerId !== user.id || rec.remainingKobo <= 0) continue;
      if (query.referredId && rec.referralId !== query.referredId) continue;
      rows.push({
        id: rec.id,
        referredId: rec.referralId,
        referredName: await nameOf(rec.referralId),
        status: 'recovered',
        statusLabel: 'To be taken back',
        amount: money(-rec.remainingKobo),
        basisLabel: 'A sale was refunded after its referral earning was paid',
        createdAt: this.iso(rec.createdAt),
        availableAt: null,
        payoutId: null,
        note: 'This comes out of your next referral earnings only, never your sales.',
        sortAt: rec.createdAt,
      });
    }
    rows.sort((a, b) => b.sortAt - a.sortAt || a.id.localeCompare(b.id));
    const { data, nextCursor } = this.page(rows, query);
    return ok({ data: data.map(({ sortAt: _s, ...row }) => row), nextCursor });
  }

  // ── Leaderboard (decision 12: approved referred sellers this month) ───────

  private async boardRows(month: string) {
    const counts = new Map<string, number>();
    for (const r of Object.values(this.db.referrals)) {
      if (!this.counts(r) || r.review === 'pending') continue;
      if (monthKey(r.createdAt) !== month) continue;
      const p = await this.userOrPerson(r.referredId);
      if (!p?.isSeller) continue;
      counts.set(r.referrerId, (counts.get(r.referrerId) ?? 0) + 1);
    }
    for (const b of this.db.board) {
      if (b.month === month) counts.set(b.personId, (counts.get(b.personId) ?? 0) + b.count);
    }
    const rows = [...counts.entries()]
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    // Opted-out people never appear and don't take a rank.
    return rows
      .filter(([id]) => !this.db.optOut[id])
      .map(([id, n], i) => ({ id, count: n, rank: i + 1 }));
  }

  private async topReferrers(month: string) {
    return new Set(
      (await this.boardRows(month)).filter((r) => r.rank <= TOP_REFERRER_COUNT).map((r) => r.id),
    );
  }

  async badgeFor(ownerId: string): Promise<AffiliateBadge | null> {
    if (!this.options.flagOn('affiliateLeaderboard')) return null;
    await this.ensureLoaded();
    const last = shiftMonth(monthKey(this.now()), 1);
    if (!(await this.topReferrers(last)).has(ownerId)) return null;
    return {
      label: 'Top referrer',
      explainer: `One of Nexa’s top ${TOP_REFERRER_COUNT} referrers in ${monthLabel(last)}: they brought the most new sellers to Nexa.`,
    };
  }

  async leaderboard(
    authorization: string | undefined,
    query: { month?: string; cursor?: string; limit?: string },
  ): Promise<MockResult<ReferralLeaderboard>> {
    const { user, error } = await this.signedIn(authorization);
    if (error) return error;
    const current = monthKey(this.now());
    const month = query.month ?? current;
    const months = [0, 1, 2].map((n) => shiftMonth(current, n));
    if (!MONTH_KEY.test(month) || !months.includes(month)) {
      return err(400, 'VALIDATION_ERROR', 'Choose one of the last three months.');
    }
    const rows = await this.boardRows(month);
    const last = shiftMonth(current, 1);
    const top = await this.topReferrers(last);
    const views = await Promise.all(
      rows.map(async (r) => {
        const p = await this.userOrPerson(r.id);
        return {
          rank: r.rank,
          displayName: p?.displayName ?? 'Nexa member',
          username: p?.username ?? '',
          storeSlug: p?.storeSlug ?? null,
          badge: top.has(r.id) ? 'Top referrer' : null,
          referredSellers: r.count,
          isMe: r.id === user.id,
        };
      }),
    );
    const me = rows.find((r) => r.id === user.id);
    const optedOut = !!this.db.optOut[user.id];
    const ordinal = (n: number) => {
      const s = ['th', 'st', 'nd', 'rd'];
      const v = n % 100;
      return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
    };
    const { data, nextCursor } = this.page(views, query);
    return ok({
      month,
      monthLabel: monthLabel(month),
      months: months.map((m) => ({ month: m, label: monthLabel(m) })),
      me: {
        rank: me?.rank ?? null,
        referredSellers: me?.count ?? (optedOut ? await this.ownCount(user.id, month) : 0),
        optedOut,
        label: optedOut
          ? 'You’ve chosen not to appear on the leaderboard.'
          : me
            ? `You’re ${ordinal(me.rank)} ${month === current ? 'this month' : `in ${monthLabel(month)}`}`
            : 'Bring in a seller to join the leaderboard.',
      },
      data,
      nextCursor,
    });
  }

  private async ownCount(userId: string, month: string) {
    let n = 0;
    for (const r of Object.values(this.db.referrals)) {
      if (r.referrerId !== userId || !this.counts(r) || r.review === 'pending') continue;
      if (monthKey(r.createdAt) !== month) continue;
      if ((await this.userOrPerson(r.referredId))?.isSeller) n++;
    }
    return n;
  }

  // ── Ambassadors ───────────────────────────────────────────────────────────

  private campus(id: string): AmbassadorCampus {
    return CAMPUSES.find((c) => c.id === id) ?? CAMPUSES[0]!;
  }

  /** Decision 10: a sign-up joined with the ambassador's code; counted in the month verified. */
  private signupsOf(userId: string) {
    return Object.values(this.db.referrals).filter(
      (r) => r.referrerId === userId && this.counts(r),
    );
  }

  private monthRecord(month: string): MonthRecord {
    return (this.db.months[month] ??= {
      month,
      approvals: [],
      version: 1,
      approvedAt: null,
      snapshot: null,
    });
  }

  private liveRow(a: AmbassadorRecord, month: string): MonthSnapshotRow {
    const all = this.signupsOf(a.userId);
    const signups = all.filter((r) => monthKey(r.createdAt) === month).length;
    const verified = all.filter(
      (r) => r.verifiedAt && r.review !== 'pending' && monthKey(r.verifiedAt) === month,
    ).length;
    const pay = ambassadorPay(verified);
    return { userId: a.userId, campusId: a.campusId, signups, verified, ...pay, entryId: null };
  }

  private rowsFor(month: string): MonthSnapshotRow[] {
    const m = this.db.months[month];
    if (m?.snapshot) return m.snapshot;
    const start = monthStart(month);
    const end = monthEnd(month);
    return Object.values(this.db.ambassadors)
      .filter((a) => a.since < end && (a.active || a.since < start))
      .map((a) => this.liveRow(a, month));
  }

  private monthStatusFor(month: string, row: MonthSnapshotRow | null): AmbassadorPeriodStatus {
    if (monthEnd(month) > this.now()) return 'open';
    const m = this.db.months[month];
    if (!m?.approvedAt) return 'awaiting_approval';
    if (!row?.entryId) return 'approved';
    return 'approved';
  }

  private async periodView(userId: string, month: string): Promise<AmbassadorPeriod> {
    const a = this.db.ambassadors[userId]!;
    const row = this.rowsFor(month).find((r) => r.userId === userId) ?? this.liveRow(a, month);
    let status = this.monthStatusFor(month, row);
    let payoutId: string | null = null;
    let paidAt: string | null = null;
    let note: string | null = null;
    if (row.entryId) {
      const e = await this.options.earnings.r8Entry(row.entryId);
      if (e?.status === 'paid') {
        status = 'paid';
        payoutId = e.payoutId;
        paidAt = e.paidAt ? this.iso(e.paidAt) : null;
      } else if (e) {
        payoutId = e.payoutId;
        if (!(await this.options.compliance.isVerifiedAdult(userId))) {
          note = (await this.keptUntil18(userId))
            ? 'Ambassador pay can be received from age 18. We’ll keep it until then.'
            : 'Verify your identity to receive this pay. You need to be 18 or older.';
        }
      }
    }
    const end = monthEnd(month);
    const daysLeft = status === 'open' ? Math.max(0, Math.ceil((end - this.now()) / DAY)) : null;
    const left = Math.max(0, AMBASSADOR_MIN_VERIFIED - row.verified);
    return {
      id: `amp_${userId}_${month}`,
      month,
      label: monthLabel(month),
      campus: this.campus(row.campusId),
      startsAt: this.iso(monthStart(month)),
      endsAt: this.iso(end),
      daysLeft,
      signups: row.signups,
      verifiedSignups: row.verified,
      minimumVerified: AMBASSADOR_MIN_VERIFIED,
      progressPercent: Math.min(100, Math.round((row.verified / AMBASSADOR_MIN_VERIFIED) * 100)),
      progressLabel:
        left > 0
          ? `${row.verified} of ${AMBASSADOR_MIN_VERIFIED} verified sign-ups for your base`
          : `Base reached: ${row.verified} verified sign-ups`,
      base: money(row.base),
      bonusPerVerified: money(AMBASSADOR_BONUS_KOBO),
      bonus: money(row.bonus),
      total: money(row.total),
      status,
      statusLabel: {
        open: daysLeft === 1 ? '1 day left' : `${daysLeft ?? 0} days left`,
        awaiting_approval: 'Being checked',
        approved: payoutId ? 'In a payout' : 'Approved',
        paid: 'Paid',
      }[status],
      payoutId,
      paidAt,
      note,
    };
  }

  private async ambassador(
    authorization: string | undefined,
  ): Promise<{ error: MockResult<never> } | { error?: undefined; user: Me; a: AmbassadorRecord }> {
    const r = await this.signedIn(authorization);
    if (r.error) return { error: r.error as MockResult<never> };
    const a = this.db.ambassadors[r.user.id];
    if (!a?.active) {
      return {
        error: err(
          403,
          'NOT_AN_AMBASSADOR',
          'The ambassador dashboard is for Nexa campus ambassadors.',
        ),
      };
    }
    return { user: r.user, a };
  }

  async getAmbassador(authorization: string | undefined): Promise<MockResult<AmbassadorDashboard>> {
    const who = await this.ambassador(authorization);
    if (who.error) return who.error;
    const { user, a } = who;
    const campus = this.campus(a.campusId);
    const code = this.codeOf(user);
    return ok({
      campus,
      since: this.iso(a.since),
      current: await this.periodView(user.id, monthKey(this.now())),
      code,
      link: this.link(code, 'ambassador', campus.shortName.toLowerCase()),
      posterTitle: `Sell on Nexa at ${campus.shortName}`,
      posterLine: `Open your store free. Use code ${code} when you join.`,
      tips: [
        'Share your link in your class and hostel WhatsApp groups.',
        'Help new sellers list their first product: a sign-up counts once they list or buy.',
        'Put your poster up where students wait: cafeterias, libraries and bus stops.',
      ],
    });
  }

  async listSignups(
    authorization: string | undefined,
    query: { period?: string; cursor?: string; limit?: string },
  ) {
    const who = await this.ambassador(authorization);
    if (who.error) return who.error;
    const month = query.period ?? monthKey(this.now());
    if (!MONTH_KEY.test(month)) return err(400, 'VALIDATION_ERROR', 'period is YYYY-MM.');
    const all = this.signupsOf(who.user.id)
      .filter(
        (r) =>
          monthKey(r.createdAt) === month || (r.verifiedAt && monthKey(r.verifiedAt) === month),
      )
      .sort((a, b) => b.createdAt - a.createdAt);
    const { data, nextCursor } = this.page(all, query);
    const rows: AmbassadorSignup[] = await Promise.all(
      data.map(async (r) => {
        const p = await this.userOrPerson(r.referredId);
        const verified = !!r.verifiedAt && r.review !== 'pending';
        return {
          id: r.id,
          displayName: p?.displayName ?? 'Nexa member',
          joinedAt: this.iso(r.createdAt),
          verified,
          verifiedAt: verified && r.verifiedAt ? this.iso(r.verifiedAt) : null,
          missing: verified
            ? null
            : r.review === 'pending' && r.verifiedAt
              ? 'Being checked by our team'
              : 'Needs to list a product or make a purchase',
        };
      }),
    );
    return ok({ data: rows, nextCursor });
  }

  async listPeriods(authorization: string | undefined) {
    const who = await this.ambassador(authorization);
    if (who.error) return who.error;
    const current = monthKey(this.now());
    const months: string[] = [];
    for (let m = shiftMonth(current, 1); monthEnd(m) > who.a.since; m = shiftMonth(m, 1))
      months.push(m);
    return ok({
      data: await Promise.all(months.map((m) => this.periodView(who.user.id, m))),
      nextCursor: null,
    });
  }

  async getPeriod(authorization: string | undefined, id: string) {
    const who = await this.ambassador(authorization);
    if (who.error) return who.error;
    const month = id.slice(-7);
    if (id !== `amp_${who.user.id}_${month}` || !MONTH_KEY.test(month)) {
      return err(404, 'NOT_FOUND', 'We couldn’t find that month.');
    }
    return ok(await this.periodView(who.user.id, month));
  }

  async createStatement(
    authorization: string | undefined,
    id: string,
    body: { format?: unknown },
  ): Promise<MockResult<StatementFile>> {
    const period = await this.getPeriod(authorization, id);
    if (period.status !== 200) return period as MockResult<never>;
    const p = period.body as AmbassadorPeriod;
    const format = body?.format === 'pdf' ? 'pdf' : body?.format === 'csv' ? 'csv' : null;
    if (!format) return err(400, 'VALIDATION_ERROR', 'Choose PDF or CSV.');
    const lines: [string, string][] = [
      ['Month', p.label],
      ['Campus', p.campus.name],
      ['Sign-ups', String(p.signups)],
      ['Verified sign-ups', String(p.verifiedSignups)],
      ['Base', naira(p.base.amountKobo)],
      ['Bonus', naira(p.bonus.amountKobo)],
      ['Total', naira(p.total.amountKobo)],
      ['Status', p.statusLabel],
    ];
    const content =
      format === 'csv'
        ? ['item,value', ...lines.map(([k, v]) => `${k},${JSON.stringify(v)}`)].join('\n')
        : `<!doctype html><html><head><meta charset="utf-8"/><style>body{font-family:Helvetica,Arial,sans-serif;font-size:12px;padding:24px}td{padding:4px 8px;border-bottom:1px solid #ddd}</style></head><body><h2>Nexa Hub ambassador statement</h2><table>${lines
            .map(([k, v]) => `<tr><td>${k}</td><td>${v.replace(/</g, '&lt;')}</td></tr>`)
            .join('')}</table></body></html>`;
    return ok(
      this.options.earnings.storeMockStatement(format, content, `nexa-ambassador-${p.month}`),
    );
  }

  // ── Period close and pay (decision 15) ────────────────────────────────────

  /** Pay a month once it has the approvals it needs: one ambassador entry each, available now. */
  private async payMonth(m: MonthRecord) {
    const rows = this.rowsFor(m.month).map((r) => ({ ...r }));
    const needed = this.approvalsNeeded(rows);
    if (m.approvals.length < needed || m.approvedAt) return;
    for (const row of rows) {
      if (row.total <= 0) continue;
      row.entryId = await this.options.earnings.addR8Entry({
        userId: row.userId,
        type: 'ambassador',
        amountKobo: row.total,
        availableAt: this.now(),
        onHold: false,
        note: `Ambassador pay, ${monthLabel(m.month)}`,
        r8: { kind: 'ambassador', referralId: null, commissionId: null },
        createdAt: Math.min(this.now(), monthEnd(m.month) + DAY),
      });
      await this.options.notifications.publish({
        event: 'ambassador_statement',
        userId: row.userId,
        target: { type: 'ambassador', id: null },
        detail: monthLabel(m.month),
      });
    }
    m.snapshot = rows;
    m.approvedAt = this.now();
  }

  private approvalsNeeded(rows: MonthSnapshotRow[]) {
    const total = rows.reduce((t, r) => t + r.total, 0);
    return rows.some((r) => r.total > AMBASSADOR_SECOND_APPROVAL_ONE_KOBO) ||
      total > AMBASSADOR_SECOND_APPROVAL_MONTH_KOBO
      ? 2
      : 1;
  }

  // ── Admin (called by admin/part-r8.ts after it checks the role) ───────────

  private async party(id: string): Promise<AdminReferralParty> {
    const p = await this.userOrPerson(id);
    return {
      userId: id,
      displayName: p?.displayName ?? 'Unknown',
      username: p?.username ?? '',
      phoneMasked: p?.phoneMasked ?? '•••',
      joinedAt: this.iso(p?.joinedAt ?? 0),
      isSeller: !!p?.isSeller,
      salesCount: (await this.options.earnings.salesCountOf(id)) || 0,
    };
  }

  private async reviewView(r: ReferralRecord): Promise<AdminReferralReview> {
    let held = 0;
    for (const c of this.commissionsOf(r.id)) {
      if (c.state !== 'active') continue;
      const e = await this.options.earnings.r8Entry(c.entryId);
      if (e?.status === 'on_hold') held += c.amountKobo;
    }
    return {
      id: r.id,
      status:
        r.blocked || r.review === 'rejected'
          ? 'rejected'
          : r.review === 'pending'
            ? 'pending'
            : 'approved',
      position: r.position,
      code: r.code,
      source: r.source,
      createdAt: this.iso(r.createdAt),
      referrer: await this.party(r.referrerId),
      referred: await this.party(r.referredId),
      signals: r.signals.map((key) => ({ key, ...SIGNAL[key] })),
      heldCommission: money(held),
      decidedBy: r.decidedBy,
      decidedAt: r.decidedAt ? this.iso(r.decidedAt) : null,
      reason: r.reason,
      version: r.version,
    };
  }

  async adminReviews(status: string | undefined) {
    await this.ensureLoaded();
    await this.refresh();
    const all = Object.values(this.db.referrals).filter((r) => r.review !== 'none' || r.blocked);
    const views = await Promise.all(all.map((r) => this.reviewView(r)));
    const want = status ?? 'pending';
    return {
      rows: views
        .filter((v) => v.status === want)
        .sort((a, b) =>
          want === 'pending'
            ? a.createdAt.localeCompare(b.createdAt)
            : b.createdAt.localeCompare(a.createdAt),
        ),
      pendingCount: views.filter((v) => v.status === 'pending').length,
    };
  }

  async adminReview(id: string) {
    await this.ensureLoaded();
    const r = this.db.referrals[id];
    return r ? this.reviewView(r) : null;
  }

  /** Approve (commission released) or reject (never earns). The admin server audits it. */
  async adminDecide(
    id: string,
    decision: 'approve' | 'reject',
    actor: AdminActor,
    reason: string,
    expectedVersion: number,
  ) {
    await this.ensureLoaded();
    const r = this.db.referrals[id];
    if (!r) return { error: err(404, 'NOT_FOUND', 'We couldn’t find that referral.') };
    if (r.blocked || r.review !== 'pending') {
      return { error: err(409, 'ALREADY_DECIDED', 'This referral was already decided.') };
    }
    if (expectedVersion !== r.version) {
      return {
        error: err(
          409,
          'STALE_VERSION',
          'Someone changed this while you were looking. Reload to see the latest.',
        ),
      };
    }
    r.review = decision === 'approve' ? 'approved' : 'rejected';
    r.decidedBy = actor;
    r.decidedAt = this.now();
    r.reason = reason;
    r.version += 1;
    if (decision === 'approve') await this.setHolds(r, false);
    else {
      await this.voidCommissions(r);
      await this.options.notifications.publish({
        event: 'referral_rejected',
        userId: r.referrerId,
        target: { type: 'referrals', id: null },
      });
    }
    await this.persist();
    return { review: await this.reviewView(r) };
  }

  private async ambassadorView(a: AmbassadorRecord): Promise<AdminAmbassador> {
    const p = await this.userOrPerson(a.userId);
    return {
      userId: a.userId,
      displayName: p?.displayName ?? 'Unknown',
      username: p?.username ?? '',
      active: a.active,
      campus: this.campus(a.campusId),
      since: this.iso(a.since),
      current: a.active ? await this.periodView(a.userId, monthKey(this.now())) : null,
      version: a.version,
    };
  }

  async adminAmbassadors() {
    await this.ensureLoaded();
    await this.refresh();
    const all = Object.values(this.db.ambassadors).sort(
      (a, b) => Number(b.active) - Number(a.active) || a.since - b.since,
    );
    return Promise.all(all.map((a) => this.ambassadorView(a)));
  }

  async adminSetAmbassador(userId: string, campusId: string, expectedVersion: number) {
    await this.ensureLoaded();
    if (!(await this.options.auth.findUserById(userId))) {
      return { error: err(404, 'NOT_FOUND', 'We couldn’t find that user.') };
    }
    if (!CAMPUSES.some((c) => c.id === campusId)) {
      return { error: err(400, 'VALIDATION_ERROR', 'Choose a campus from the list.') };
    }
    const a = this.db.ambassadors[userId];
    const version = a?.version ?? 0;
    if (expectedVersion !== version) {
      return {
        error: err(
          409,
          'STALE_VERSION',
          'Someone changed this while you were looking. Reload to see the latest.',
        ),
      };
    }
    const before = a ? { active: a.active, campusId: a.campusId } : null;
    this.db.ambassadors[userId] = {
      userId,
      campusId,
      since: a?.active ? a.since : this.now(),
      active: true,
      version: version + 1,
    };
    await this.persist();
    return { before, ambassador: await this.ambassadorView(this.db.ambassadors[userId]!) };
  }

  async adminRemoveAmbassador(userId: string, expectedVersion: number) {
    await this.ensureLoaded();
    const a = this.db.ambassadors[userId];
    if (!a?.active) return { error: err(404, 'NOT_FOUND', 'This person isn’t an ambassador.') };
    if (expectedVersion !== a.version) {
      return {
        error: err(
          409,
          'STALE_VERSION',
          'Someone changed this while you were looking. Reload to see the latest.',
        ),
      };
    }
    a.active = false;
    a.version += 1;
    await this.persist();
    return { ambassador: await this.ambassadorView(a) };
  }

  private async monthView(month: string): Promise<AdminAmbassadorMonth> {
    const m = this.monthRecord(month);
    const rows = this.rowsFor(month);
    const needed = this.approvalsNeeded(rows);
    const total = rows.reduce((t, r) => t + r.total, 0);
    let status: AmbassadorPeriodStatus = this.monthStatusFor(month, null);
    if (m.approvedAt) {
      const paid = await Promise.all(
        rows
          .filter((r) => r.entryId)
          .map(async (r) => (await this.options.earnings.r8Entry(r.entryId!))?.status === 'paid'),
      );
      status = paid.length > 0 && paid.every(Boolean) ? 'paid' : 'approved';
    }
    return {
      month,
      label: monthLabel(month),
      status,
      total: money(total),
      periods: await Promise.all(
        rows.map(async (r) => ({
          ambassador: await this.party(r.userId),
          period: await this.periodView(r.userId, month),
        })),
      ),
      approvals: m.approvals.map((x) => ({ admin: x.admin, at: this.iso(x.at), reason: x.reason })),
      approvalsNeeded: needed,
      secondApprovalReason:
        needed < 2
          ? null
          : rows.some((r) => r.total > AMBASSADOR_SECOND_APPROVAL_ONE_KOBO)
            ? `One ambassador’s month is over ${naira(AMBASSADOR_SECOND_APPROVAL_ONE_KOBO)}.`
            : `The month’s total is over ${naira(AMBASSADOR_SECOND_APPROVAL_MONTH_KOBO)}.`,
      payoutBatchLabel: m.approvedAt ? 'Goes in the next weekly payout' : null,
      version: m.version,
    };
  }

  async adminMonth(month: string) {
    await this.ensureLoaded();
    await this.refresh();
    if (!MONTH_KEY.test(month)) return { error: err(400, 'VALIDATION_ERROR', 'month is YYYY-MM.') };
    return { month: await this.monthView(month) };
  }

  /** One approval from a finance admin; the second, from another admin, above the threshold. */
  async adminApproveMonth(
    month: string,
    actor: AdminActor,
    reason: string,
    expectedVersion: number,
  ) {
    await this.ensureLoaded();
    await this.refresh();
    if (!MONTH_KEY.test(month)) return { error: err(400, 'VALIDATION_ERROR', 'month is YYYY-MM.') };
    if (monthEnd(month) > this.now()) {
      return {
        error: err(409, 'INVALID_STATE', 'This month isn’t over yet. Approve it after it closes.'),
      };
    }
    const m = this.monthRecord(month);
    if (m.approvedAt)
      return { error: err(409, 'ALREADY_DECIDED', 'This month was already approved.') };
    if (expectedVersion !== m.version) {
      return {
        error: err(
          409,
          'STALE_VERSION',
          'Someone changed this while you were looking. Reload to see the latest.',
        ),
      };
    }
    if (m.approvals.some((x) => x.admin.id === actor.id)) {
      return {
        error: err(
          403,
          'SELF_APPROVAL_NOT_ALLOWED',
          'A different admin has to give the second approval.',
        ),
      };
    }
    m.approvals.push({ admin: actor, at: this.now(), reason });
    m.version += 1;
    await this.payMonth(m);
    await this.persist();
    return { month: await this.monthView(month) };
  }

  campuses() {
    return CAMPUSES;
  }

  // ── Tests and Dev settings ────────────────────────────────────────────────

  async referralOf(referredId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.referrals).find((r) => r.referredId === referredId) ?? null;
  }

  async recoveriesOf(referrerId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.recoveries).filter((r) => r.referrerId === referrerId);
  }

  /** Dev settings: approve everything waiting (so a demo can earn straight away). */
  async approveAllPending(actor: AdminActor) {
    await this.ensureLoaded();
    for (const r of Object.values(this.db.referrals)) {
      if (r.review === 'pending' && !r.blocked) {
        await this.adminDecide(r.id, 'approve', actor, 'Approved from Dev settings', r.version);
      }
    }
  }
}
