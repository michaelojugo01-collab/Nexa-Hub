import type {
  AccountResolution,
  AdminActor,
  LedgerAccountKey,
  EarningsSummary,
  EarningsTransaction,
  Me,
  NoPayoutReason,
  OrderType,
  Payout,
  PayoutAccount,
  PayoutDetail,
  PayoutStatus,
  StatementFile,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { bankFixtures, UNSUPPORTED_BANK_CODE } from '../fixtures/banks';
import { fixtureSupporters, productRecords, storeRecords, tipFixtures } from '../fixtures';
import { mockLog as logger } from '../log';
import type { MockOrderServer } from '../orders/server';
import { platformFeeKobo, TIP_FEE_LABEL, tipFeeKobo } from '../orders/fees';
import type { MockPersistence } from '../persistence';
import { refundOrderFixtures } from '../fixtures/refunds';
import { R8_AGE_NOTE, R8_IDENTITY_NOTE } from '../referrals/rules';
import { KEMI_ACCOUNT, KEMI_USER_ID } from '../fixtures/kemi';
import { kemiEntries } from '../fixtures/kemi-records';
import type { MockStoreServer } from '../stores/server';
import { directoryUsers } from '../admin/directory';
import { BUCKET_ACCOUNT, Journal, transfer, type Bucket, type LedgerLineRecord } from './ledger';

/**
 * Fake earnings and payouts backend (F7). A PRETEND SERVER, NOT A LEDGER: it keeps a list of
 * entries (sales, refunds, reversals, adjustments) and payouts, and works out every figure the
 * app shows from them, here, so all screens agree. The real backend's double-entry ledger is
 * a different, heavily reviewed module.
 *
 * The rules below are Part 9 defaults, NOT FINAL (docs/decisions.md).
 */

/** Decision #5 (default): digital earnings become available after 3 days. */
export const DIGITAL_HOLD_DAYS = 3;
/** R5: a held physical sale's placeholder release time (it has no date until confirmed). */

/** R7-1 (PROPOSED, not final): why an under-18 seller's payouts wait, in the server's words. */
const PAYOUT_GUARD = {
  code: 'PAYOUT_REQUIRES_ADULT' as const,
  title: 'Payouts need an adult’s details',
  message:
    'You can keep selling and your earnings are safe. Because you’re under 18, we can only pay out once a parent or guardian adds their details.',
  steps: [
    'A parent or guardian verifies their identity',
    'Their bank account receives your payouts',
  ],
};
const PAYOUT_ADULT_ACCOUNT_MESSAGE =
  'Because you’re under 18, payouts go to a parent or guardian’s account once they’ve added their details.';

const PHYSICAL_HELD_PLACEHOLDER_MS = 3650 * 86_400_000;
const R8_HELD_LABEL = 'Releases when the buyer confirms they got their order.';
const PHYSICAL_HELD_LABEL = 'Releases when the buyer confirms they got it.';
/** R9: a service sale's words while in escrow (the services mock sets the dated version). */
const SERVICE_ESCROW_LABEL = 'In escrow. Releases when the buyer approves the work.';
/** Decision #6 (default): ₦1,000 minimum payout; less carries over to the next week. */
export const MINIMUM_PAYOUT_KOBO = 100_000;
/** Decision #12 (default): Tier 0 sellers can receive up to ₦50,000 in total. */
export const TIER0_PAYOUT_LIMIT_KOBO = 5_000_000;
/** F13 (default, not final): Tier 1 (BVN or NIN) sellers can receive ₦5,000,000 a calendar month. */
export const TIER1_MONTHLY_LIMIT_KOBO = 500_000_000;

/** The limit a tier puts on payouts (F13). Tier 2 has no Nexa limit. */
export function payoutLimitFor(
  tier: number,
): { limitKobo: number; period: 'total' | 'month' } | null {
  if (tier <= 0) return { limitKobo: TIER0_PAYOUT_LIMIT_KOBO, period: 'total' };
  if (tier === 1) return { limitKobo: TIER1_MONTHLY_LIMIT_KOBO, period: 'month' };
  return null;
}

/** The start of the Lagos calendar month that `ms` falls in (WAT = UTC+1, no DST). */
export function lagosMonthStart(ms: number) {
  const wat = new Date(ms + 3_600_000);
  return Date.UTC(wat.getUTCFullYear(), wat.getUTCMonth(), 1) - 3_600_000;
}
/** Proposed (F7): changing the payout account holds payouts for 24 hours. */
export const ACCOUNT_CHANGE_HOLD_HOURS = 24;
/** Proposed (F7): weekly payouts on Mondays at 10:00 in Lagos (09:00 UTC). */
export const PAYOUT_WEEKDAY_UTC = 1;
export const PAYOUT_HOUR_UTC = 9;
export const FEE_LABEL = '5% + ₦10';

/** What the earnings mock tells the notification worker (F9). */
export type EarningsEvent =
  | {
      type: 'sale';
      sellerId: string;
      entryId: string;
      netKobo: number;
      productTitle: string;
      buyerFirstName: string | null;
    }
  | {
      type: 'payout_paid' | 'payout_failed' | 'payout_frozen';
      sellerId: string;
      payoutId: string;
      amountKobo: number;
    }
  | { type: 'bank_account_changed'; sellerId: string; first: boolean }
  /** F8 → R8: a completed refund or lost chargeback (the referral mock reverses commission). */
  | { type: 'refund'; sellerId: string; orderId: string; paidOut: boolean }
  /** R8: a membership payment, physical order or released service (their mocks tell the seller). */
  | { type: 'other_sale'; sellerId: string; entryId: string }
  /** R5 → R8: a held physical sale settled (confirmed, or about to be refunded). */
  | { type: 'sale_released'; sellerId: string; orderId: string }
  | {
      /** R1: a tip arrived (net of the fee on the amount paid). */
      type: 'tip';
      sellerId: string;
      entryId: string;
      orderId: string;
      netKobo: number;
      buyerFirstName: string | null;
    };

/** R8 money in the earnings (proposed): what a referral or ambassador entry is. */
export type R8EntryKind = 'commission' | 'reversal' | 'recovered' | 'void' | 'ambassador';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const CAMPAIGN_IDENTITY_NOTE =
  'Verify your identity to receive campaign pay. You need to be 18 or older.';
/** R14 + R7: shown before an under-18 joins a campaign. */
export const CAMPAIGN_UNDER_18_NOTE =
  'You’re under 18, so you can post and earn, but we can’t pay you out yet. We keep what you earn for you until we can.';
const CAMPAIGN_AGE_NOTE =
  'Campaign pay can be received from age 18. We’ll keep your campaign earnings until then.';

/** R15: the fee rule and where ticket money waits, in words. */
export const TICKET_FEE_LABEL = '5% + ₦10 per order';
export const TICKET_HELD_LABEL = 'Paid after the event';

export type Entry = {
  id: string;
  sellerId: string;
  type:
    | 'sale'
    | 'tip'
    | 'subscription'
    | 'refund'
    | 'reversal'
    | 'adjustment'
    | 'airdrop'
    | 'referral'
    | 'ambassador'
    | 'campaign'
    | 'ticket';
  /** R1: tip entries (and their refund/reversal) keep the tip's visibility. */
  tip?: { orderId: string; visibility: 'public' | 'private' } | null;
  grossKobo: number;
  feeKobo: number;
  netKobo: number;
  createdAt: number;
  availableAt: number;
  payoutId: string | null;
  order: { id: string; productId: string; productTitle: string } | null;
  buyerFirstName: string | null;
  /** F11: who bought (server side only; analytics shows a masked reference). */
  buyerId?: string | null;
  note: string | null;
  /** F8: held while the buyer's bank disputes the payment (chargeback). */
  onHold?: boolean;
  /**
   * R5 physical sales (Buyer Protection): pending with no date until the buyer confirms or the
   * order confirms itself (`releasePhysical`); `availableAt` is a placeholder far ahead.
   */
  heldUntilConfirmed?: boolean;
  /** R5: the server's words while held ("Releases when the buyer confirms…"). */
  releaseLabel?: string | null;
  /**
   * R9 service sales: held in the ledger's escrow account (`escrow_hold`) until the buyer
   * approves or the 72-hour timer ends (`releaseService`); status `in_escrow`, no date.
   */
  inEscrow?: boolean;
  /** R15: a ticket order of this event; its money waits in `event_proceeds`, not escrow. */
  event?: {
    eventId: string;
    /**
     * Part B, money moves beside the sales: paid early (`early`, and `early_taken` in the held
     * money), what Nexa's reserve covered, and what the organiser paid back.
     */
    part?: 'early' | 'early_taken' | 'cover' | 'recovery';
  };
  /** F12 Part C: a manual adjustment (two-person approved) and its other ledger account. */
  adjustmentId?: string;
  /** R12: `airdropId:sellerId`, so approving or retrying never pays twice. */
  airdropKey?: string;
  counterAccount?: LedgerAccountKey;
  /** R8 (proposed): a referral commission (or its reversal) or ambassador pay. */
  r8?: { kind: R8EntryKind; referralId: string | null; commissionId: string | null };
  /** R14: a clipper's pay for one post (or its reversal), out of `ownerId`'s campaign escrow. */
  campaign?: { campaignId: string; submissionId: string; ownerId: string; reversal: boolean };
};

/** Money paid only to verified adults (F13 Tier 1, 18+): R8 pay and R14 campaign pay. */
const needsIdentity = (e: Entry) => !!e.r8 || !!e.campaign;

/** R12: one paid order as the Earner mock sees it (server side only; amounts in kobo). */
export type VolumeFact = {
  id: string;
  orderId: string;
  sellerId: string;
  buyerId: string | null;
  grossKobo: number;
  /** When the hold ended or the buyer confirmed; null while pending or held. */
  completedAt: number | null;
  /** When it was refunded or reversed. */
  undoneAt: number | null;
};

/** F12 Part C: an approved adjustment between two platform accounts (no seller involved). */
type PlatformAdjustment = {
  id: string;
  debit: LedgerAccountKey;
  credit: LedgerAccountKey;
  amountKobo: number;
  at: number;
  note: string;
};

/** F12 Part C: what happened to a payout, for the admin panel (oldest first). */
export type PayoutHistoryEvent = {
  at: number;
  action:
    | 'created'
    | 'sent'
    | 'returned'
    | 'retrying'
    | 'paid'
    | 'frozen'
    | 'paused'
    | 'resumed'
    | 'retried'
    | 'unfrozen';
  by: AdminActor | null;
  note: string | null;
};

export type AdminPayoutActionName = 'pause' | 'resume' | 'retry' | 'freeze' | 'unfreeze';

/** F12 Part C: the words a seller sees when the team pauses or freezes a payout. */
export const PAUSED_NOTICE =
  'We’re checking this payout before we send it. It will be on its way soon; you don’t need to do anything.';
export const ADMIN_FROZEN_NOTICE =
  'Our team is checking this payout before it’s sent. We’ll contact you if we need anything.';

/** How a payout run ends (Dev settings). */
export type PayoutRunOutcome = 'paid' | 'failed_then_paid' | 'failed_twice_frozen';

type PayoutRecord = {
  id: string;
  sellerId: string;
  status: PayoutStatus;
  amountKobo: number;
  entryIds: string[];
  scheduledFor: number;
  paidAt: number | null;
  reference: string;
  bankName: string;
  accountNumberMasked: string;
  reason: string | null;
  attempts: number;
  createdAt: number;
  /** failed_then_paid / failed_twice_frozen: what the retry does, and when. */
  plan: 'retry_succeeds' | 'retry_fails' | null;
  retryAt: number | null;
  /** F12 Part C (admin panel). Optional so older saved mock data still loads. */
  paused?: boolean;
  frozenBy?: 'system' | 'admin' | null;
  beforeFreeze?: { status: PayoutStatus; paused: boolean } | null;
  notice?: string | null;
  history?: PayoutHistoryEvent[];
  version?: number;
  updatedAt?: number;
};

type AccountRecord = {
  bankCode: string;
  bankName: string;
  accountName: string;
  /** Server side only: never in a response or a log. */
  accountNumber: string;
  verifiedAt: number;
  payoutsHeldUntil: number | null;
  changes: number[];
};

type Resolution = {
  id: string;
  sellerId: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  nameCheck: 'ok' | 'warning' | 'blocked';
  expiresAt: number;
};

type Db = {
  entries: Record<string, Entry>;
  payouts: Record<string, PayoutRecord>;
  accounts: Record<string, AccountRecord>;
  tiers: Record<string, number>;
  /** ms added to the clock by Dev settings → "Advance time". */
  offsetMs: number;
  payoutsDisabled: boolean;
  seq: number;
  /** F12 Part C: approved adjustments between platform accounts. */
  platformAdjustments: PlatformAdjustment[];
  /** R14: paid campaign budgets (payments clearing → campaign escrow + Nexa's fee). */
  campaignFunding: CampaignFunding[];
  /** R14 Part B: what a settled campaign gave back (once per campaign). */
  campaignRefunds: CampaignRefundRecord[];
  /** R15 Part B: money put into (or taken out of) the reserve, and early payouts made. */
  eventReserve?: { id: string; kobo: number; at: number }[];
  eventEarly?: { id: string; eventId: string; kobo: number; closed: boolean }[];
};

/** R14: one paid campaign. `ownerId` is the campaign's owner; the fee is on top of the budget. */
export type CampaignFunding = {
  campaignId: string;
  ownerId: string;
  orderId: string | null;
  title: string;
  budgetKobo: number;
  feeKobo: number;
  at: number;
  /** Nexa's own campaigns are funded from the marketing budget, not by a payment. */
  fromMarketing?: boolean;
};

/** R14 Part B: the unused budget and the same share of the fee, back to where they came from. */
export type CampaignRefundRecord = {
  campaignId: string;
  budgetKobo: number;
  feeKobo: number;
  at: number;
};

export type MockEarningsServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  orders?: MockOrderServer;
  persistence: MockPersistence;
  now?: () => number;
};

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;
export const maskAccount = (n: string) => `•••• ${n.slice(-4)}`;
const day = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Africa/Lagos',
  });

/** Next Monday 09:00 UTC strictly after `ms`. */
export function nextPayoutDate(ms: number) {
  const d = new Date(ms);
  d.setUTCHours(PAYOUT_HOUR_UTC, 0, 0, 0);
  let add = (PAYOUT_WEEKDAY_UTC - d.getUTCDay() + 7) % 7;
  if (add === 0 && d.getTime() <= ms) add = 7;
  return d.getTime() + add * DAY;
}

/** A tiny seeded random for repeatable fixtures. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

const BUYERS = ['Chidi', 'Ngozi', 'Tolu', 'Ifeanyi', 'Halima', 'Bisi', 'Emeka', 'Zainab', 'Kunle'];

/** F11: the busy seller's history length (12 months). */
export const HISTORY_DAYS = 365;

const BUYER_NAMES = [
  ...BUYERS,
  'Amina',
  'Segun',
  'Ifeoma',
  'Yusuf',
  'Funke',
  'Obinna',
  'Kemi',
  'Musa',
  'Nneka',
  'Femi',
  'Adaobi',
  'Sani',
  'Ronke',
  'Uche',
  'Hauwa',
  'Dayo',
  'Chiamaka',
  'Bola',
  'Efe',
  'Temi',
];

const LAGOS_OFFSET = HOUR; // Africa/Lagos is UTC+1 all year (no daylight saving).

/** 00:00 Africa/Lagos of the day `ms` falls in. */
export function lagosDayStart(ms: number) {
  return Math.floor((ms + LAGOS_OFFSET) / DAY) * DAY - LAGOS_OFFSET;
}

/** Eid al-Fitr and Eid al-Adha (Sallah) dates, approximate, by year (month is 1-based). */
const SALLAH: Record<number, [number, number][]> = {
  2025: [
    [3, 30],
    [6, 6],
  ],
  2026: [
    [3, 20],
    [5, 27],
  ],
  2027: [
    [3, 10],
    [5, 16],
  ],
};

/**
 * Expected sales on a Lagos day, from real-life patterns: end-of-month salary days, weekends,
 * the run-up to Christmas, the days before Sallah, a quiet January, and slow growth over the
 * year (older months are smaller).
 */
function salesPerDay(dayStart: number, daysAgo: number) {
  const d = new Date(dayStart + LAGOS_OFFSET);
  const dom = d.getUTCDate();
  const month = d.getUTCMonth() + 1;
  const weekday = d.getUTCDay(); // 0 = Sunday
  let m = 1;
  if (dom >= 25 || dom <= 2) m *= 1.7;
  m *= [1.1, 1, 1, 1, 1, 1.2, 1.35][weekday]!;
  if (month === 12 && dom >= 10 && dom <= 24) m *= 2.4;
  if (month === 12 && (dom === 25 || dom === 26)) m *= 0.6;
  if (month === 1) m *= 0.45;
  for (const [sm, sd] of SALLAH[d.getUTCFullYear()] ?? []) {
    const eid = Date.UTC(d.getUTCFullYear(), sm - 1, sd);
    const before = (eid - Date.UTC(d.getUTCFullYear(), month - 1, dom)) / DAY;
    if (before >= 0 && before <= 4) m *= 2;
  }
  const growth = 0.6 + 0.4 * (1 - daysAgo / HISTORY_DAYS);
  return 2.2 * m * growth;
}

/** Hours (Lagos) people buy: lunchtime and evenings, Friday evenings most of all. */
const HOUR_WEIGHTS = [0, 0, 0, 0, 0, 0, 1, 2, 3, 3, 4, 5, 6, 5, 4, 4, 5, 6, 8, 11, 12, 10, 6, 3];

function saleHour(dayStart: number, rand: () => number) {
  const friday = new Date(dayStart + LAGOS_OFFSET).getUTCDay() === 5;
  const weights = HOUR_WEIGHTS.map((w, h) => (friday && h >= 19 && h <= 21 ? w * 1.8 : w));
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let h = 0; h < 24; h++) {
    r -= weights[h]!;
    if (r < 0) return h;
  }
  return 20;
}

/**
 * F12 Part C: payouts for a few directory-only sellers (admin view only; they can't sign in), so
 * the payout queue has one of every state. Added after every other fixture, so earlier ids stay
 * the same.
 */
function addQueueFixtures(db: Db, start: number) {
  const sellers = directoryUsers(start).filter((u) => u.store && u.bank);
  const plans: {
    status: PayoutStatus;
    grossKobo: number[];
    createdAgo: number;
    frozenBy?: 'system';
    plan?: PayoutRecord['plan'];
  }[] = [
    { status: 'scheduled', grossKobo: [450_000, 1_200_000, 300_000], createdAgo: 2 * HOUR },
    { status: 'scheduled', grossKobo: [60_000_000, 72_500_000], createdAgo: 2 * HOUR },
    { status: 'processing', grossKobo: [800_000, 250_000], createdAgo: 20 * 60_000 },
    {
      status: 'failed',
      grossKobo: [2_000_000],
      createdAgo: 20 * 60_000,
      plan: 'retry_fails',
    },
    {
      status: 'retrying',
      grossKobo: [1_500_000, 500_000],
      createdAgo: 2 * DAY,
      plan: 'retry_succeeds',
    },
    {
      status: 'frozen',
      grossKobo: [3_000_000, 900_000],
      createdAgo: 4 * DAY,
      frozenBy: 'system',
    },
    { status: 'paid', grossKobo: [700_000, 1_100_000], createdAgo: 6 * DAY },
    { status: 'scheduled', grossKobo: [150_000, 220_000], createdAgo: 2 * HOUR },
  ];
  plans.forEach((plan, i) => {
    const u = sellers[i];
    if (!u) return;
    const createdAt = start - plan.createdAgo;
    const entryIds = plan.grossKobo.map((gross, k) => {
      const id = `txn_${(db.seq++).toString(36).padStart(4, '0')}`;
      const fee = platformFeeKobo(gross);
      const at = createdAt - (DIGITAL_HOLD_DAYS + 2 + k) * DAY;
      db.entries[id] = {
        id,
        sellerId: u.id,
        type: 'sale',
        grossKobo: gross,
        feeKobo: fee,
        netKobo: gross - fee,
        createdAt: at,
        availableAt: at + DIGITAL_HOLD_DAYS * DAY,
        payoutId: null,
        order: null,
        buyerFirstName: BUYERS[(i + k) % BUYERS.length]!,
        note: null,
      };
      return id;
    });
    const amount = entryIds.reduce((t, id) => t + db.entries[id]!.netKobo, 0);
    const id = `pyt_${(db.seq++).toString(36).padStart(4, '0')}`;
    const paid = plan.status === 'paid';
    const returned = ['failed', 'retrying', 'frozen'].includes(plan.status);
    const history: PayoutHistoryEvent[] = [
      { at: createdAt, action: 'created', by: null, note: null },
    ];
    if (plan.status !== 'scheduled') {
      history.push({ at: createdAt + 60_000, action: 'sent', by: null, note: null });
    }
    if (returned) {
      history.push({
        at: createdAt + 10 * 60_000,
        action: 'returned',
        by: null,
        note: 'The bank returned the payment: the account is closed or blocked.',
      });
    }
    if (plan.status === 'frozen') {
      history.push({
        at: createdAt + DAY,
        action: 'returned',
        by: null,
        note: 'The retry was returned too.',
      });
      history.push({ at: createdAt + DAY, action: 'frozen', by: null, note: null });
    }
    if (paid) history.push({ at: createdAt + 2 * HOUR, action: 'paid', by: null, note: null });
    db.payouts[id] = {
      id,
      sellerId: u.id,
      status: plan.status,
      amountKobo: amount,
      entryIds,
      scheduledFor: plan.status === 'scheduled' ? nextPayoutDate(start) : createdAt,
      paidAt: paid ? createdAt + 2 * HOUR : null,
      reference: `NXP-${id.slice(4).toUpperCase()}-Q${i}`,
      bankName: u.bank!.bankName,
      accountNumberMasked: maskAccount(u.bank!.accountNumber),
      reason:
        plan.status === 'failed'
          ? 'The bank returned the payment: the account is closed or blocked.'
          : plan.status === 'retrying'
            ? 'The bank returned the payment. We’ll try again soon.'
            : plan.status === 'frozen'
              ? 'Two attempts were returned by the bank. We’ve paused this payout; our team will contact you to fix your bank details.'
              : null,
      attempts: plan.status === 'frozen' ? 2 : plan.status === 'scheduled' ? 0 : 1,
      createdAt,
      plan: plan.plan ?? null,
      retryAt: plan.status === 'failed' || plan.status === 'retrying' ? start + 20 * HOUR : null,
      frozenBy: plan.frozenBy ?? null,
      history,
      version: 1,
      updatedAt: createdAt,
    };
    for (const e of entryIds) db.entries[e]!.payoutId = id;
  });
}

export class MockEarningsServer {
  private db: Db;
  /** F12 Part C: the double-entry projection of `db` (rebuilt on load, never saved). */
  private journal = new Journal();
  private loaded: Promise<void> | null = null;
  private readonly realNow: () => number;

  constructor(private readonly options: MockEarningsServerOptions) {
    this.realNow = options.now ?? (() => Date.now());
    this.db = this.fresh();
    options.auth.onReset(() => this.reset());
    // F6 purchases: a pending sale for the seller the moment the order is fulfilled.
    options.orders?.onFulfilled((order) => this.recordSale(order));
  }

  /** The mock's clock, including Dev "Advance time". */
  now() {
    return this.realNow() + this.db.offsetMs;
  }

  // ── Fixtures ──────────────────────────────────────────────────────────────

  private fresh(): Db {
    const db: Db = {
      entries: {},
      payouts: {},
      accounts: {},
      tiers: { usr_adaeze: 1, usr_kemi: 1 },
      offsetMs: 0,
      payoutsDisabled: false,
      seq: 1,
      platformAdjustments: [],
      campaignFunding: [],
      campaignRefunds: [],
    };
    const start = this.realNow();
    const add = (e: Omit<Entry, 'id'>) => {
      const id = `txn_${(db.seq++).toString(36).padStart(4, '0')}`;
      db.entries[id] = { ...e, id } as Entry;
      return id;
    };
    const sale = (
      sellerId: string,
      productId: string,
      at: number,
      buyer: string,
      buyerId: string | null = null,
    ): Omit<Entry, 'id'> => {
      const p = productRecords.find((x) => x.id === productId)!;
      const gross = p.price!.amountKobo;
      const fee = platformFeeKobo(gross);
      return {
        sellerId,
        type: 'sale',
        grossKobo: gross,
        feeKobo: fee,
        netKobo: gross - fee,
        createdAt: at,
        availableAt: at + DIGITAL_HOLD_DAYS * DAY,
        payoutId: null,
        order: { id: `ord_fx_${db.seq}`, productId, productTitle: p.title },
        buyerFirstName: buyer,
        buyerId,
        note: null,
      };
    };

    // R1: the fixture tips (fixtures/r1.ts), the same ones the orders mock holds.
    const names: Record<string, string> = {
      usr_chidi: 'Chidi',
      usr_ngozi: 'Ngozi',
      ...fixtureSupporters,
    };
    for (const t of tipFixtures) {
      const sellerId = storeRecords().find((st) => st.slug === t.storeSlug)?.ownerId;
      if (!sellerId) continue;
      const fee = tipFeeKobo(t.amountKobo);
      const at = start - t.agoMs;
      add({
        sellerId,
        type: 'tip',
        tip: { orderId: t.orderId, visibility: t.visibility },
        grossKobo: t.amountKobo,
        feeKobo: fee,
        netKobo: t.amountKobo - fee,
        createdAt: at,
        availableAt: at + DIGITAL_HOLD_DAYS * DAY,
        payoutId: null,
        order: { id: t.orderId, productId: '', productTitle: 'Tip' },
        buyerFirstName: names[t.userId] ?? null,
        buyerId: t.userId,
        note: null,
      });
    }

    // Tunde (studysmartabuja): one first sale yesterday, no bank account yet.
    add(sale('usr_tunde', 'prd_002', start - 20 * HOUR, 'Chidi'));

    // Adaeze (adaezeprints): twelve months of sales with real-life patterns (F11: salary days,
    // weekends, Christmas, Sallah, a quiet January, evening peaks), weekly payouts, two refunds,
    // a reversal and one payout that failed once before it was paid.
    db.accounts.usr_adaeze = {
      bankCode: '058',
      bankName: 'Guaranty Trust Bank (GTBank)',
      accountName: 'ADAEZE OKAFOR',
      accountNumber: '0123456789',
      verifiedAt: start - HISTORY_DAYS * DAY,
      payoutsHeldUntil: null,
      changes: [],
    };
    const rand = seeded(7);
    const hers = ['prd_001', 'prd_007', 'prd_013', 'prd_019', 'prd_025', 'prd_033'];
    const ids: string[] = [];
    const buyers: { id: string; name: string }[] = [];
    const pickBuyer = () => {
      // About a third of sales are from returning buyers.
      if (buyers.length > 20 && rand() < 0.33) return buyers[Math.floor(rand() * buyers.length)]!;
      const b = {
        id: `byr_${(buyers.length + 1).toString(36).padStart(3, '0')}`,
        name: BUYER_NAMES[Math.floor(rand() * BUYER_NAMES.length)]!,
      };
      buyers.push(b);
      return b;
    };
    for (let d = HISTORY_DAYS; d >= 0; d--) {
      const dayStart = lagosDayStart(start - d * DAY);
      const count = Math.floor(salesPerDay(dayStart, d) + rand());
      for (let k = 0; k < count; k++) {
        const at = dayStart + saleHour(dayStart, rand) * HOUR + Math.floor(rand() * 59) * 60_000;
        if (at > start - 60_000) continue;
        const buyer = pickBuyer();
        const product = hers[Math.floor(rand() * hers.length)]!;
        ids.push(add(sale('usr_adaeze', product, at, buyer.name, buyer.id)));
      }
    }
    const refundOf = (id: string, daysAfter: number, type: 'refund' | 'reversal') => {
      const s = db.entries[id]!;
      const at = s.createdAt + daysAfter * DAY;
      add({
        ...s,
        type,
        grossKobo: -s.grossKobo,
        feeKobo: -s.feeKobo,
        netKobo: -s.netKobo,
        createdAt: at,
        availableAt: at,
        payoutId: null,
        note:
          type === 'refund'
            ? 'Refunded to the buyer.'
            : 'Reversed: the buyer’s bank charged the payment back.',
      });
    };
    refundOf(ids[5]!, 2, 'refund');
    refundOf(ids[20]!, 1, 'refund');
    refundOf(ids[31]!, 5, 'reversal');

    // F8: Adaeze's sales to Chidi and Ngozi (refund fixtures), one already refunded, one held
    // for a chargeback.
    for (const f of refundOrderFixtures) {
      const at = start - f.paidAgoMs;
      const s = sale(f.sellerId, f.productId, at, f.buyerFirstName);
      s.order = { ...s.order!, id: f.orderId };
      const id = add({ ...s, onHold: f.onHold ?? false });
      if (f.revokedAgoMs) {
        const refundAt = start - f.revokedAgoMs;
        add({
          ...db.entries[id]!,
          type: 'refund',
          grossKobo: -s.grossKobo,
          feeKobo: -s.feeKobo,
          netKobo: -s.netKobo,
          createdAt: refundAt,
          availableAt: refundAt,
          note: 'Refunded to the buyer.',
        });
      }
    }

    // Weekly payouts of everything available, up to two weeks ago.
    let payoutAt = nextPayoutDate(start - HISTORY_DAYS * DAY);
    let n = 0;
    while (payoutAt < start - 7 * DAY) {
      const due = Object.values(db.entries).filter(
        (e) => e.sellerId === 'usr_adaeze' && !e.payoutId && e.availableAt <= payoutAt,
      );
      const amount = due.reduce((sum, e) => sum + e.netKobo, 0);
      if (amount >= MINIMUM_PAYOUT_KOBO) {
        const id = `pyt_${(db.seq++).toString(36).padStart(4, '0')}`;
        const failedOnce = n === 9;
        db.payouts[id] = {
          id,
          sellerId: 'usr_adaeze',
          status: 'paid',
          amountKobo: amount,
          entryIds: due.map((e) => e.id),
          scheduledFor: payoutAt,
          paidAt: payoutAt + (failedOnce ? DAY + 2 * HOUR : 2 * HOUR),
          reference: `NXP-${id.slice(4).toUpperCase()}-${String(n).padStart(3, '0')}`,
          bankName: 'Guaranty Trust Bank (GTBank)',
          accountNumberMasked: '•••• 6789',
          reason: failedOnce
            ? 'The first attempt was returned by the bank (temporary error). Paid on the retry.'
            : null,
          attempts: failedOnce ? 2 : 1,
          createdAt: payoutAt,
          plan: null,
          retryAt: null,
          history: [
            { at: payoutAt, action: 'created', by: null, note: null },
            ...(failedOnce
              ? [
                  {
                    at: payoutAt + HOUR,
                    action: 'returned' as const,
                    by: null,
                    note: 'Temporary error at the bank.',
                  },
                ]
              : []),
            {
              at: payoutAt + (failedOnce ? DAY + 2 * HOUR : 2 * HOUR),
              action: 'paid',
              by: null,
              note: null,
            },
          ],
        };
        for (const e of due) e.payoutId = id;
        n += 1;
      }
      payoutAt += 7 * DAY;
    }

    addKemiHistory(db, start);
    addQueueFixtures(db, start);
    return db;
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) {
          const fresh = this.fresh();
          const saved = JSON.parse(json) as Partial<Db>;
          this.db = { ...fresh, ...saved };
          // R6: Kemi's history (ids `txn_k…`, `pyt_k…`) comes from the seed when older saved
          // data has none of it.
          if (saved.entries && !Object.keys(saved.entries).some(isKemiId)) {
            this.db.entries = { ...pick(fresh.entries, isKemiId), ...saved.entries };
            this.db.payouts = { ...pick(fresh.payouts, isKemiId), ...saved.payouts };
            this.db.accounts = {
              ...pick(fresh.accounts, (k) => k === KEMI_USER_ID),
              ...saved.accounts,
            };
          }
          this.journal = new Journal();
        }
      })
      .catch(() => undefined);
    return this.loaded.then(() => this.ageReady());
  }

  /** Bumped on every change, so analytics (F11) knows when its cached figures are stale. */
  private version = 0;

  get dataVersion() {
    return `${this.version}:${this.db.seq}:${this.db.offsetMs}`;
  }

  private async persist() {
    this.version += 1;
    this.syncLedger();
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock earnings could not be saved'));
  }

  async reset() {
    this.version += 1;
    this.db = this.fresh();
    this.journal = new Journal();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  private iso(ms: number) {
    return new Date(ms).toISOString();
  }

  /** Sellers, and (R8) anyone with referral or ambassador pay: buyers can be paid too. */
  async mayBePaid(user: Pick<Me, 'id' | 'roles'>) {
    await this.ensureLoaded();
    return (
      user.roles.includes('seller') ||
      this.entriesOf(user.id).some(needsIdentity) ||
      // R15: brands and campus groups sell tickets without a store.
      this.entriesOf(user.id).some((e) => e.type === 'ticket') ||
      (await this.r8Payee(user.id)) ||
      (await this.isCampaignPayee(user.id))
    );
  }

  /** R14: a clipper with an approved post can add a bank account before the first pay. */
  private campaignPayee: (userId: string) => Promise<boolean> = async () => false;
  private readonly campaignPayees = new Set<string>();
  setCampaignPayeeLookup(lookup: (userId: string) => Promise<boolean>) {
    this.campaignPayee = lookup;
  }
  private async isCampaignPayee(userId: string) {
    const yes = await this.campaignPayee(userId);
    if (yes) this.campaignPayees.add(userId);
    else this.campaignPayees.delete(userId);
    return yes;
  }

  /** R8: someone who will earn (an ambassador) before their first entry exists. */
  private r8Payee: (userId: string) => Promise<boolean> = async () => false;
  setR8PayeeLookup(lookup: (userId: string) => Promise<boolean>) {
    this.r8Payee = lookup;
  }

  private async payee(authorization: string | undefined) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!(await this.mayBePaid(user))) {
      return { error: err(403, 'NOT_SELLER', 'Start selling to see your earnings.') };
    }
    for (const tick of this.tickers) await tick();
    await this.advancePayouts(user.id);
    return { user };
  }

  // ── Derived state (everything the app shows is worked out here) ───────────

  private statusOf(e: Entry): EarningsTransaction['status'] {
    const payout = e.payoutId ? this.db.payouts[e.payoutId] : undefined;
    if (payout?.status === 'paid') return 'paid';
    if (e.onHold) return 'on_hold';
    if (e.inEscrow) return 'in_escrow';
    return e.availableAt <= this.now() ? 'available' : 'pending';
  }

  private entriesOf(sellerId: string) {
    return Object.values(this.db.entries).filter((e) => e.sellerId === sellerId);
  }

  private payoutsOf(sellerId: string) {
    return Object.values(this.db.payouts)
      .filter((p) => p.sellerId === sellerId)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  private sum(entries: Entry[]) {
    return entries.reduce((total, e) => total + e.netKobo, 0);
  }

  /** Entries a payout run would cover now: available, not in a payout yet. */
  private due(sellerId: string) {
    const r8Allowed = this.r8PayAllowed(sellerId);
    return (
      this.entriesOf(sellerId)
        .filter((e) => !e.payoutId && !e.onHold && !e.inEscrow && e.availableAt <= this.now())
        // R8: referral and ambassador money waits for verified adult identity (never other money).
        // R14 campaign pay follows the same rule (D1).
        .filter((e) => !needsIdentity(e) || r8Allowed)
        // A voided post's pay and its reversal cancel out: neither goes into a payout.
        .filter((e) => !e.campaign || !this.isVoidedPost(e.campaign.submissionId))
        .sort((a, b) => a.createdAt - b.createdAt)
    );
  }

  private isVoidedPost(submissionId: string) {
    return Object.values(this.db.entries).some(
      (e) => e.campaign?.submissionId === submissionId && e.campaign.reversal,
    );
  }

  /** R8: whether this person's referral and ambassador money may be paid (F13 Tier 1, 18+). */
  private r8PayAllowed: (userId: string) => boolean = () => true;
  setR8PayLookup(lookup: (userId: string) => boolean) {
    this.r8PayAllowed = lookup;
  }

  /**
   * R7-1: under-18s, by a verified date of birth or else the student's own answer (the campus
   * mock knows; flag off: nobody). `ready`: both are loaded, so nobody is paid by mistake.
   */
  private minor: (sellerId: string) => boolean = () => false;
  private ageReady: () => Promise<void> = async () => undefined;
  setCampus(campus: { isMinor: (userId: string) => boolean; ready: () => Promise<void> }) {
    this.minor = (id) => campus.isMinor(id);
    this.ageReady = () => campus.ready();
  }

  /** R7-1, for other servers (the setup checklist, referral notes). */
  async isMinor(userId: string) {
    await this.ensureLoaded();
    return this.minor(userId);
  }

  /** F13: the verification server owns tiers; without it, the F7 fixture tiers. */
  private tierOf: (sellerId: string) => number = (id) => this.db.tiers[id] ?? 0;
  setTierLookup(lookup: (sellerId: string) => number) {
    this.tierOf = lookup;
  }

  private tierLimitOf(sellerId: string) {
    const tier = this.tierOf(sellerId);
    const rule = payoutLimitFor(tier);
    if (!rule) return null;
    const from = rule.period === 'month' ? lagosMonthStart(this.now()) : 0;
    // Paid payouts count towards the limit (by the day they were paid).
    const received = this.payoutsOf(sellerId)
      .filter((p) => p.status === 'paid' && (p.paidAt ?? p.createdAt) >= from)
      .reduce((total, p) => total + p.amountKobo, 0);
    return { tier, limit: rule.limitKobo, received, period: rule.period };
  }

  /** F13 (GET /v1/me/verification): the limit, what counts towards it, and the period. */
  async payoutLimit(sellerId: string) {
    await this.ensureLoaded();
    return this.tierLimitOf(sellerId);
  }

  /** Why there is no next payout, or the next payout. `buyer`: only R8 pay is possible. */
  /** Campaign pay is all that waits for this person (or all they could earn so far). */
  private earnsOnlyCampaigns(userId: string) {
    const waiting = this.entriesOf(userId).filter((e) => needsIdentity(e) && !e.payoutId);
    return waiting.length ? waiting.every((e) => e.campaign) : this.campaignPayees.has(userId);
  }

  private plan(
    sellerId: string,
    buyer = false,
  ): {
    next: { date: number; amountKobo: number; entryIds: string[]; notice?: string | null } | null;
    reason: NoPayoutReason | null;
    message: string | null;
  } {
    const none = (reason: NoPayoutReason, message: string) => ({ next: null, reason, message });
    const open = this.payoutsOf(sellerId).find((p) =>
      ['scheduled', 'processing', 'failed', 'retrying', 'frozen'].includes(p.status),
    );
    if (this.db.payoutsDisabled) {
      return none(
        'payouts_disabled',
        'Payouts are paused for a short while. Your earnings are safe.',
      );
    }
    if (this.minor(sellerId)) {
      // R8, R14: a buyer has only referral, ambassador or campaign pay, kept until 18 (no selling
      // words).
      if (buyer)
        return none(
          'age_required',
          this.earnsOnlyCampaigns(sellerId) ? CAMPAIGN_AGE_NOTE : R8_AGE_NOTE,
        );
      // R7-1: earnings keep accruing; payouts wait for a verified adult's details.
      return none('adult_details_required', PAYOUT_GUARD.message);
    }
    if (open?.status === 'frozen') {
      return none(
        'frozen',
        open.frozenBy === 'admin'
          ? ADMIN_FROZEN_NOTICE
          : 'A payout couldn’t be completed and is paused. Our team will contact you.',
      );
    }
    if (open) {
      return {
        next: {
          date: open.retryAt ?? open.scheduledFor,
          amountKobo: open.amountKobo,
          entryIds: open.entryIds,
          notice: open.paused ? (open.notice ?? PAUSED_NOTICE) : null,
        },
        reason: null,
        message: null,
      };
    }
    // R8: when referral or ambassador pay is all there is, say what it is waiting for.
    if (!this.r8PayAllowed(sellerId) && this.due(sellerId).length === 0) {
      const waiting = this.entriesOf(sellerId).filter((e) => needsIdentity(e) && !e.payoutId);
      if (buyer || this.sum(waiting) > 0) {
        // Words for what they actually earn: campaigns only, or referrals (with or without them).
        const campaigns = this.earnsOnlyCampaigns(sellerId);
        return this.tierOf(sellerId) >= 1
          ? none('age_required', campaigns ? CAMPAIGN_AGE_NOTE : R8_AGE_NOTE)
          : none('identity_required', campaigns ? CAMPAIGN_IDENTITY_NOTE : R8_IDENTITY_NOTE);
      }
    }
    const account = this.db.accounts[sellerId];
    if (!account) {
      return none('no_payout_account', 'Add your bank account so we can pay you.');
    }
    if (account.payoutsHeldUntil && account.payoutsHeldUntil > this.now()) {
      return none(
        'account_change_hold',
        `You changed your bank account. For your safety, payouts start again on ${day(account.payoutsHeldUntil)}.`,
      );
    }
    let due = this.due(sellerId);
    const tier = this.tierLimitOf(sellerId);
    if (tier) {
      const room = tier.limit - tier.received;
      const upgrade = tier.tier === 0 ? 'Verify your identity' : 'Upgrade to Tier 2 (documents)';
      if (room <= 0) {
        return none(
          'tier_limit',
          tier.period === 'month'
            ? `You’ve received ${naira(tier.limit)} this month. ${upgrade} to receive more, or wait until next month.`
            : `You’ve received ${naira(tier.limit)} in payouts. ${upgrade} to receive more.`,
        );
      }
      // Whole entries only, oldest first, while they fit under the limit.
      let total = 0;
      const fits = due.filter((e) => {
        if (total + e.netKobo > room) return false;
        total += e.netKobo;
        return true;
      });
      const heldBack = due.length - fits.length;
      due = fits;
      if (heldBack > 0 && this.sum(due) < MINIMUM_PAYOUT_KOBO) {
        return none(
          'tier_limit',
          tier.period === 'month'
            ? `You can receive up to ${naira(tier.limit)} a month at your level. ${upgrade} to receive more.`
            : `You can receive up to ${naira(tier.limit)} until you verify your identity.`,
        );
      }
    }
    const amount = this.sum(due);
    if (amount < MINIMUM_PAYOUT_KOBO) {
      return none(
        'below_minimum',
        `Payouts start at ${naira(MINIMUM_PAYOUT_KOBO)}. What you have now carries over to next week.`,
      );
    }
    return {
      next: {
        date: nextPayoutDate(this.now()),
        amountKobo: amount,
        entryIds: due.map((e) => e.id),
      },
      reason: null,
      message: null,
    };
  }

  /** Failed → retrying → paid / frozen, scheduled → paid, by the clock. */
  private async advancePayouts(sellerId: string) {
    let changed = false;
    // R7-1: nothing new is sent to an under-18. Money already with the bank still finishes.
    const held = this.minor(sellerId);
    for (const p of this.payoutsOf(sellerId)) {
      if (held && p.status !== 'processing') continue;
      const due =
        (p.status === 'scheduled' && !p.paused && p.scheduledFor <= this.now()) ||
        (p.status === 'processing' && this.now() >= (p.updatedAt ?? p.createdAt) + HOUR);
      if (due && !this.db.payoutsDisabled) {
        p.status = 'paid';
        p.paidAt = this.now();
        p.attempts = Math.max(1, p.attempts);
        this.touch(p, { action: 'paid', by: null, note: null });
        changed = true;
        await this.emit({
          type: 'payout_paid',
          sellerId,
          payoutId: p.id,
          amountKobo: p.amountKobo,
        });
        continue;
      }
      if (p.status === 'failed' && p.retryAt && this.now() >= p.createdAt + HOUR) {
        p.status = 'retrying';
        p.reason = `The bank returned the payment: the account is closed or blocked. We’ll try again on ${day(p.retryAt)}.`;
        this.touch(p, { action: 'retrying', by: null, note: null });
        changed = true;
      }
      if (p.status === 'retrying' && p.retryAt && this.now() >= p.retryAt) {
        p.attempts += 1;
        if (p.plan === 'retry_succeeds') {
          p.status = 'paid';
          p.paidAt = this.now();
          p.reason = 'The first attempt was returned by the bank. Paid on the retry.';
        } else {
          p.status = 'frozen';
          p.reason =
            'Two attempts were returned by the bank. We’ve paused this payout; our team will contact you to fix your bank details.';
          p.frozenBy = 'system';
        }
        this.touch(
          p,
          p.status === 'paid'
            ? { action: 'paid', by: null, note: null }
            : { action: 'frozen', by: null, note: 'The retry was returned too.' },
        );
        changed = true;
        await this.emit({
          type: p.status === 'paid' ? 'payout_paid' : 'payout_frozen',
          sellerId,
          payoutId: p.id,
          amountKobo: p.amountKobo,
        });
      }
    }
    if (changed) await this.persist();
  }

  private txView(e: Entry): EarningsTransaction {
    return {
      id: e.id,
      type: e.type,
      status: this.statusOf(e),
      gross: money(e.grossKobo),
      fee: money(e.feeKobo),
      net: money(e.netKobo),
      feeLabel:
        e.type === 'sale' || e.type === 'subscription'
          ? FEE_LABEL
          : e.type === 'tip'
            ? TIP_FEE_LABEL
            : e.type === 'ticket' && !e.event?.part
              ? TICKET_FEE_LABEL
              : null,
      order: e.tip ? null : e.order,
      tip: e.tip ? { orderId: e.tip.orderId, visibility: e.tip.visibility } : null,
      buyerFirstName: e.buyerFirstName,
      createdAt: this.iso(e.createdAt),
      availableAt: e.heldUntilConfirmed || e.inEscrow ? null : this.iso(e.availableAt),
      payoutId: e.payoutId,
      note: e.note,
      ...(e.heldUntilConfirmed ? { releaseLabel: e.releaseLabel ?? PHYSICAL_HELD_LABEL } : {}),
      ...(e.inEscrow ? { releaseLabel: e.releaseLabel ?? SERVICE_ESCROW_LABEL } : {}),
    };
  }

  private payoutTxView(p: PayoutRecord): EarningsTransaction {
    return {
      id: `tx_${p.id}`,
      type: 'payout',
      status: p.status === 'paid' ? 'paid' : 'pending',
      gross: money(p.amountKobo),
      fee: money(0),
      net: money(p.amountKobo),
      feeLabel: null,
      order: null,
      buyerFirstName: null,
      createdAt: this.iso(p.paidAt ?? p.createdAt),
      availableAt: null,
      payoutId: p.id,
      note: `${p.bankName} ${p.accountNumberMasked}`,
    };
  }

  private payoutView(p: PayoutRecord): Payout {
    return {
      id: p.id,
      status: p.status,
      amount: money(p.amountKobo),
      scheduledFor: this.iso(p.scheduledFor),
      paidAt: p.paidAt ? this.iso(p.paidAt) : null,
      reference: p.reference,
      account: { bankName: p.bankName, accountNumberMasked: p.accountNumberMasked },
      reason: p.reason,
      notice:
        this.minor(p.sellerId) && ['scheduled', 'failed', 'retrying'].includes(p.status)
          ? PAYOUT_GUARD.message
          : (p.notice ?? null),
      attempts: p.attempts,
      createdAt: this.iso(p.createdAt),
    };
  }

  // ── Endpoints ─────────────────────────────────────────────────────────────

  /** GET /v1/earnings/summary */
  async summary(authorization: string | undefined): Promise<MockResult<EarningsSummary>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    const entries = this.entriesOf(user.id);
    const unpaid = entries.filter((e) => this.statusOf(e) !== 'paid');
    const held = unpaid.filter((e) => e.onHold);
    // R9: service sales in escrow are their own total (never pending or available).
    const escrow = unpaid.filter((e) => !e.onHold && e.inEscrow);
    const pending = unpaid.filter((e) => !e.onHold && !e.inEscrow && e.availableAt > this.now());
    const available = unpaid.filter((e) => !e.onHold && !e.inEscrow && e.availableAt <= this.now());
    const paidToDate = this.payoutsOf(user.id)
      .filter((p) => p.status === 'paid')
      .reduce((total, p) => total + p.amountKobo, 0);
    const buyer = !user.roles.includes('seller');
    const plan = this.plan(user.id, buyer);
    // The Tier 0 limit is for sales money; a buyer's R8 pay waits for Tier 1 altogether.
    // R7-1: under 18, no limit and no "Verify your identity": it wouldn't unlock payouts.
    const tier =
      (buyer && this.tierOf(user.id) === 0) || this.minor(user.id)
        ? null
        : this.tierLimitOf(user.id);
    const lagosDay = (ms: number) => new Date(ms + HOUR).toISOString().slice(0, 10); // WAT = UTC+1
    const today = entries.filter(
      (e) => e.type === 'sale' && lagosDay(e.createdAt) === lagosDay(this.now()),
    );
    const first = entries
      .filter((e) => e.type === 'sale')
      .sort((a, b) => a.createdAt - b.createdAt)[0];
    return ok({
      pending: money(this.sum(pending)),
      // R5: held physical sales have no date until confirmed, so they don't set the next one.
      nextAvailableAt: pending.some((e) => !e.heldUntilConfirmed)
        ? this.iso(
            Math.min(...pending.filter((e) => !e.heldUntilConfirmed).map((e) => e.availableAt)),
          )
        : null,
      available: money(this.sum(available)),
      paidToDate: money(paidToDate),
      nextPayout: plan.next
        ? {
            date: this.iso(plan.next.date),
            amount: money(plan.next.amountKobo),
            ...(plan.next.notice ? { notice: plan.next.notice } : {}),
          }
        : null,
      noPayoutReason: plan.reason,
      noPayoutMessage: plan.message,
      minimumPayout: money(MINIMUM_PAYOUT_KOBO),
      tierLimit: tier
        ? {
            tier: tier.tier,
            limit: money(tier.limit),
            received: money(tier.received),
            reached: tier.received >= tier.limit,
          }
        : null,
      today: { salesCount: today.length, net: money(this.sum(today)) },
      firstSale: first ? { transactionId: first.id, at: this.iso(first.createdAt) } : null,
      feeLabel: FEE_LABEL,
      onHold: held.length ? money(this.sum(held)) : null,
      inEscrow: escrow.length ? money(this.sum(escrow)) : null,
      ...(plan.reason === 'adult_details_required'
        ? { payoutGuard: { ...PAYOUT_GUARD, steps: [...PAYOUT_GUARD.steps] } }
        : {}),
    });
  }

  /** GET /v1/earnings/transactions (unpaginated here; the route paginates). */
  async transactions(
    authorization: string | undefined,
    type: string | undefined,
  ): Promise<MockResult<EarningsTransaction[]>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    if (
      type &&
      !['sale', 'tip', 'refund', 'payout', 'referral', 'campaign', 'ticket'].includes(type)
    ) {
      return err(
        400,
        'VALIDATION_ERROR',
        'type must be sale, tip, refund, payout, referral, campaign or ticket.',
      );
    }
    const rows = [
      ...this.entriesOf(user.id).map((e) => this.txView(e)),
      ...this.payoutsOf(user.id).map((p) => this.payoutTxView(p)),
    ]
      .filter(
        (t) =>
          !type ||
          (type === 'sale' && t.type === 'sale') ||
          (type === 'tip' && t.type === 'tip') ||
          (type === 'refund' && (t.type === 'refund' || t.type === 'reversal')) ||
          (type === 'payout' && t.type === 'payout') ||
          (type === 'campaign' && t.type === 'campaign') ||
          (type === 'ticket' && t.type === 'ticket') ||
          // R8: referral commission and ambassador pay share one filter.
          (type === 'referral' && (t.type === 'referral' || t.type === 'ambassador')),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return ok(rows);
  }

  /** GET /v1/payouts (unpaginated here) */
  async payouts(authorization: string | undefined): Promise<MockResult<Payout[]>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    return ok(this.payoutsOf(user.id).map((p) => this.payoutView(p)));
  }

  /** GET /v1/payouts/{id} (proposed) */
  async payout(authorization: string | undefined, id: string): Promise<MockResult<PayoutDetail>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    const p = this.db.payouts[id];
    if (!p || p.sellerId !== user.id) return err(404, 'NOT_FOUND', 'We couldn’t find that payout.');
    return ok({
      ...this.payoutView(p),
      entries: p.entryIds.map((eid) => this.txView(this.db.entries[eid]!)),
    });
  }

  /** GET /v1/banks (proposed) */
  banks() {
    return ok({ data: bankFixtures, nextCursor: null });
  }

  private resolutions = new Map<string, Resolution>();

  /** POST /v1/payout-account/resolve (proposed). Test numbers in docs/decisions.md. */
  async resolve(
    authorization: string | undefined,
    body: { bankCode?: string; accountNumber?: string },
  ): Promise<MockResult<AccountResolution>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    const number = body.accountNumber ?? '';
    if (!/^\d{10}$/.test(number)) {
      return err(400, 'INVALID_ACCOUNT_NUMBER', 'Account numbers have 10 digits.');
    }
    const bank = bankFixtures.find((b) => b.code === body.bankCode);
    if (!bank) return err(400, 'VALIDATION_ERROR', 'Choose your bank.');
    if (bank.code === UNSUPPORTED_BANK_CODE) {
      return err(
        422,
        'BANK_NOT_SUPPORTED',
        'Payouts to this bank aren’t available yet. Choose another bank.',
      );
    }
    if (number.endsWith('1111')) {
      return err(
        422,
        'ACCOUNT_RESOLVE_FAILED',
        'We couldn’t find that account. Check the number and the bank.',
      );
    }
    const own = (user.displayName ?? 'Nexa Seller').toUpperCase();
    const nameCheck = number.endsWith('9999')
      ? 'blocked'
      : number.endsWith('0000')
        ? 'warning'
        : 'ok';
    const resolution: Resolution = {
      id: this.id('rsv'),
      sellerId: user.id,
      bankCode: bank.code,
      accountNumber: number,
      accountName:
        nameCheck === 'blocked'
          ? 'GLOBAL TRADING VENTURES LTD'
          : nameCheck === 'warning'
            ? `${own.split(' ')[0] ?? own} A. NWANKWO`
            : own,
      nameCheck,
      expiresAt: this.realNow() + 15 * 60_000,
    };
    this.resolutions.set(resolution.id, resolution);
    return ok({
      resolveId: resolution.id,
      bankCode: bank.code,
      bankName: bank.name,
      accountName: resolution.accountName,
      nameCheck,
      message:
        nameCheck === 'blocked'
          ? 'This account isn’t in your name. Payouts can only go to an account in your own name.'
          : nameCheck === 'warning'
            ? 'This name is a little different from the name on your profile. Only continue if it’s your account.'
            : null,
    });
  }

  private accountView(a: AccountRecord): PayoutAccount {
    return {
      bankCode: a.bankCode,
      bankName: a.bankName,
      accountName: a.accountName,
      accountNumberMasked: maskAccount(a.accountNumber),
      verifiedAt: this.iso(a.verifiedAt),
      payoutsHeldUntil:
        a.payoutsHeldUntil && a.payoutsHeldUntil > this.now() ? this.iso(a.payoutsHeldUntil) : null,
    };
  }

  /** GET /v1/payout-account (proposed) */
  async getAccount(authorization: string | undefined): Promise<MockResult<PayoutAccount>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    const a = this.db.accounts[user.id];
    return a ? ok(this.accountView(a)) : err(404, 'NOT_FOUND', 'No payout account yet.');
  }

  /** PUT /v1/payout-account — a security action: needs a fresh step-up token. */
  async putAccount(
    authorization: string | undefined,
    body: { resolveId?: string; acceptNameWarning?: boolean },
    stepUpToken: string | undefined,
  ): Promise<MockResult<PayoutAccount>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    if (this.minor(user.id)) {
      return err(403, 'PAYOUT_REQUIRES_ADULT', PAYOUT_ADULT_ACCOUNT_MESSAGE);
    }
    const r = body.resolveId ? this.resolutions.get(body.resolveId) : undefined;
    if (!r || r.sellerId !== user.id || r.expiresAt < this.realNow()) {
      return err(400, 'VALIDATION_ERROR', 'Look up the account again before saving it.');
    }
    if (r.nameCheck === 'blocked') {
      return err(
        422,
        'ACCOUNT_NAME_MISMATCH',
        'This account isn’t in your name. Payouts can only go to an account in your own name.',
      );
    }
    if (r.nameCheck === 'warning' && !body.acceptNameWarning) {
      return err(422, 'ACCOUNT_NAME_MISMATCH', 'Confirm that this account is yours to continue.');
    }
    const existing = this.db.accounts[user.id];
    const recent = (existing?.changes ?? []).filter((t) => t > this.now() - 30 * DAY);
    if (recent.length >= 3) {
      return err(
        423,
        'PAYOUT_ACCOUNT_LOCKED',
        `You’ve changed your bank account 3 times this month. You can change it again on ${day(recent[0]! + 30 * DAY)}.`,
      );
    }
    if (!this.options.auth.consumeStepUp(user.id, stepUpToken)) {
      return err(403, 'STEP_UP_REQUIRED', 'Confirm it’s you with the code we send to your phone.');
    }
    const bank = bankFixtures.find((b) => b.code === r.bankCode)!;
    this.db.accounts[user.id] = {
      bankCode: bank.code,
      bankName: bank.name,
      accountName: r.accountName,
      accountNumber: r.accountNumber,
      verifiedAt: this.now(),
      payoutsHeldUntil: existing ? this.now() + ACCOUNT_CHANGE_HOLD_HOURS * HOUR : null,
      changes: existing ? [...recent, this.now()] : [],
    };
    this.resolutions.delete(r.id);
    await this.persist();
    await this.emit({ type: 'bank_account_changed', sellerId: user.id, first: !existing });
    return ok(this.accountView(this.db.accounts[user.id]!));
  }

  // ── Statements (proposed) ─────────────────────────────────────────────────

  private statements = new Map<
    string,
    { expiresAt: number; format: 'csv' | 'pdf'; body: string }
  >();

  /** POST /v1/earnings/statements: a short-lived signed URL for a CSV or PDF. */
  async createStatement(
    authorization: string | undefined,
    body: { from?: string; to?: string; format?: string },
  ): Promise<MockResult<StatementFile>> {
    const { user, error } = await this.payee(authorization);
    if (error) return error;
    const valid = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
    if (!valid(body.from) || !valid(body.to) || body.from! > body.to!) {
      return err(400, 'VALIDATION_ERROR', 'Choose a start date before the end date.');
    }
    if (body.format !== 'csv' && body.format !== 'pdf') {
      return err(400, 'VALIDATION_ERROR', 'Choose PDF or CSV.');
    }
    const from = Date.parse(`${body.from}T00:00:00+01:00`);
    const to = Date.parse(`${body.to}T23:59:59+01:00`);
    const rows = (await this.transactions(authorization, undefined)).body as EarningsTransaction[];
    const inRange = rows.filter((t) => {
      const at = Date.parse(t.createdAt);
      return at >= from && at <= to;
    });
    const k = (m: { amountKobo: number }) => (m.amountKobo / 100).toFixed(2);
    const csv = [
      'date,type,product,buyer,gross_ngn,fee_ngn,net_ngn,status,available_from,payout',
      ...inRange.map((t) =>
        [
          t.createdAt.slice(0, 10),
          t.type,
          JSON.stringify(t.order?.productTitle ?? t.note ?? ''),
          t.buyerFirstName ?? '',
          k(t.gross),
          k(t.fee),
          k(t.net),
          t.status,
          t.availableAt?.slice(0, 10) ?? '',
          t.payoutId ?? '',
        ].join(','),
      ),
    ].join('\n');
    const html = `<!doctype html><html><head><meta charset="utf-8"/><style>body{font-family:Helvetica,Arial,sans-serif;font-size:11px;padding:24px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:4px;text-align:left}td.n{text-align:right}</style></head><body><h2>Nexa Hub earnings statement</h2><p>${body.from} to ${body.to} · ${user.displayName ?? ''}</p><table><tr><th>Date</th><th>Type</th><th>Item</th><th>Gross</th><th>Fee</th><th>Net</th><th>Status</th></tr>${inRange
      .map(
        (t) =>
          `<tr><td>${t.createdAt.slice(0, 10)}</td><td>${t.type}</td><td>${(t.order?.productTitle ?? t.note ?? '').replace(/</g, '&lt;')}</td><td class="n">${naira(t.gross.amountKobo)}</td><td class="n">${naira(t.fee.amountKobo)}</td><td class="n">${naira(t.net.amountKobo)}</td><td>${t.status}</td></tr>`,
      )
      .join('')}</table></body></html>`;
    const id = this.id('stm');
    const expiresAt = this.realNow() + 5 * 60_000;
    this.statements.set(id, {
      expiresAt,
      format: body.format,
      body: body.format === 'csv' ? csv : html,
    });
    return ok({
      url: `https://files.mock.nexahub.app/statements/${id}.${body.format}?exp=${expiresAt}`,
      fileName: `nexa-statement-${body.from}-to-${body.to}.${body.format}`,
      contentType: body.format === 'csv' ? 'text/csv' : 'application/pdf',
      expiresAt: this.iso(expiresAt),
    });
  }

  /** R8: another mock's statement (ambassador months), served the same way as F7's. */
  storeMockStatement(format: 'csv' | 'pdf', body: string, fileName: string): StatementFile {
    const id = this.id('stm');
    const expiresAt = this.realNow() + 5 * 60_000;
    this.statements.set(id, { expiresAt, format, body });
    return {
      url: `https://files.mock.nexahub.app/statements/${id}.${format}?exp=${expiresAt}`,
      fileName: `${fileName}.${format}`,
      contentType: format === 'csv' ? 'text/csv' : 'application/pdf',
      expiresAt: this.iso(expiresAt),
    };
  }

  /** The app's mock file layer: the content behind a statement URL (or null if expired). */
  statementContent(url: string): { format: 'csv' | 'pdf'; body: string } | null {
    const m = /\/statements\/([^.]+)\.(csv|pdf)\?exp=(\d+)$/.exec(url);
    const s = m ? this.statements.get(m[1]!) : undefined;
    if (!s || s.expiresAt < this.realNow()) return null;
    return { format: s.format, body: s.body };
  }

  // ── F11 hooks (analytics) ─────────────────────────────────────────────────

  /** Every entry of a seller (copies). Analytics builds its money figures from exactly these. */
  async analyticsEntries(sellerId: string) {
    await this.ensureLoaded();
    // Seller analytics are about the seller's own sales: R8, campaign and ticket money is not in
    // them (an event shows its own sales).
    return this.entriesOf(sellerId)
      .filter(
        (
          e,
        ): e is Entry & {
          type: Exclude<Entry['type'], 'referral' | 'ambassador' | 'campaign' | 'ticket'>;
        } =>
          e.type !== 'referral' &&
          e.type !== 'ambassador' &&
          e.type !== 'campaign' &&
          e.type !== 'ticket' &&
          !e.event,
      )
      .map((e) => ({ ...e, order: e.order ? { ...e.order } : null }));
  }

  /** Pending, available and the next payout, the same figures GET /v1/earnings/summary shows. */
  async payoutFigures(sellerId: string) {
    await this.ensureLoaded();
    const entries = this.entriesOf(sellerId);
    const unpaid = entries.filter((e) => this.statusOf(e) !== 'paid' && !e.onHold && !e.inEscrow);
    const plan = this.plan(sellerId);
    return {
      pendingKobo: this.sum(unpaid.filter((e) => e.availableAt > this.now())),
      availableKobo: this.sum(unpaid.filter((e) => e.availableAt <= this.now())),
      nextPayoutKobo: plan.next ? plan.next.amountKobo : 0,
      nextPayoutAt: plan.next ? plan.next.date : null,
    };
  }

  // ── F10 hook (trending) ───────────────────────────────────────────────────

  /** Sales that were not refunded or reversed: order, product and time (ms). */
  async saleEvents(): Promise<{ orderId: string; productId: string; at: number }[]> {
    await this.ensureLoaded();
    const entries = Object.values(this.db.entries);
    const undone = new Set(
      entries.filter((e) => e.type === 'refund' || e.type === 'reversal').map((e) => e.order?.id),
    );
    return entries
      .filter((e) => e.type === 'sale' && e.order && !undone.has(e.order.id))
      .map((e) => ({ orderId: e.order!.id, productId: e.order!.productId, at: e.createdAt }));
  }

  /**
   * R12: sales, tips and membership payments for the Earner mock. Adjustments (and later
   * airdrops and referral earnings) are not sales, so they never appear here.
   */
  async volumeFacts(): Promise<VolumeFact[]> {
    await this.ensureLoaded();
    const undone = new Map<string, number>();
    const entries = Object.values(this.db.entries);
    for (const e of entries) {
      if ((e.type === 'refund' || e.type === 'reversal') && e.order) {
        undone.set(e.order.id, e.createdAt);
      }
    }
    return entries
      .filter((e) => e.type === 'sale' || e.type === 'tip' || e.type === 'subscription')
      .map((e) => ({
        id: e.id,
        orderId: e.order?.id ?? e.id,
        sellerId: e.sellerId,
        buyerId: e.buyerId ?? null,
        grossKobo: e.grossKobo,
        completedAt:
          e.onHold || e.heldUntilConfirmed || e.inEscrow || e.availableAt > this.now()
            ? null
            : e.availableAt,
        undoneAt: (e.order && undone.get(e.order.id)) ?? null,
      }));
  }

  /** R12: when the next pending sale completes (the Earner mock looks again then). */
  async nextCompletionAt() {
    await this.ensureLoaded();
    let next = Infinity;
    for (const e of Object.values(this.db.entries)) {
      if (e.availableAt > this.now() && e.availableAt < next) next = e.availableAt;
    }
    return next;
  }

  /** Dev settings and tests (R12): a sale that is already completed, as a real entry. */
  async addCompletedSale(sellerId: string, grossKobo: number, buyerId: string) {
    await this.ensureLoaded();
    const fee = platformFeeKobo(grossKobo);
    const id = this.id('txn');
    const orderId = `ord_dev_${id}`;
    this.db.entries[id] = {
      id,
      sellerId,
      type: 'sale',
      grossKobo,
      feeKobo: fee,
      netKobo: grossKobo - fee,
      createdAt: this.now(),
      availableAt: this.now(),
      payoutId: null,
      order: { id: orderId, productId: '', productTitle: 'Test sale' },
      buyerFirstName: 'Test',
      buyerId,
      note: null,
    };
    await this.persist();
    return orderId;
  }

  // ── F6 hook ───────────────────────────────────────────────────────────────

  /**
   * A fulfilled order is a pending sale for the product's seller, at once. The seller is the
   * owner of the store the order was placed with (any product: fixtures, products sellers
   * created in the app, the generated catalogue).
   */
  async recordSale(order: {
    id: string;
    /** R1: a tip becomes a `tip` entry (fee on the amount paid); bundles are sales. */
    type?: OrderType;
    tip?: { visibility: 'public' | 'private' };
    userId: string;
    productId: string;
    productTitle: string;
    storeSlug: string;
    priceKobo: number;
    feeKobo: number;
    sellerNetKobo: number;
  }) {
    // R14: an owner funding a campaign isn't a sale; the campaigns mock records it.
    // R15: the events mock records ticket money (organisers without a store too).
    if (order.type === 'campaign' || order.type === 'ticket') return;
    await this.ensureLoaded();
    if (Object.values(this.db.entries).some((e) => e.order?.id === order.id)) return;
    const stores = await this.options.stores.allStoreRecords();
    const store =
      stores.find((s) => s.slug === order.storeSlug) ??
      stores.find((s) => s.previousSlug === order.storeSlug);
    const sellerId = store?.ownerId;
    if (!sellerId) {
      logger.warn(`[earnings] no seller for order ${order.id} (store ${order.storeSlug})`);
      return;
    }
    const buyer = await this.options.auth.findUserById(order.userId);
    const at = this.now();
    const id = this.id('txn');
    const isTip = order.type === 'tip';
    // R3: membership payments are their own entry type (same fee rule as sales, R3-11).
    const isMembership = order.type === 'subscription';
    // R5: a physical sale is held until the buyer confirms (Buyer Protection).
    const isPhysical = order.type === 'physical';
    // R9: a service sale goes into escrow until the buyer approves (or the 72-hour timer).
    const isService = order.type === 'service';
    this.db.entries[id] = {
      id,
      sellerId,
      type: isTip ? 'tip' : isMembership ? 'subscription' : 'sale',
      tip: isTip ? { orderId: order.id, visibility: order.tip?.visibility ?? 'public' } : null,
      grossKobo: order.priceKobo,
      feeKobo: order.feeKobo,
      netKobo: order.sellerNetKobo,
      createdAt: at,
      availableAt:
        isPhysical || isService ? at + PHYSICAL_HELD_PLACEHOLDER_MS : at + DIGITAL_HOLD_DAYS * DAY,
      ...(isPhysical ? { heldUntilConfirmed: true, releaseLabel: PHYSICAL_HELD_LABEL } : {}),
      ...(isService ? { inEscrow: true, releaseLabel: SERVICE_ESCROW_LABEL } : {}),
      payoutId: null,
      order: {
        id: order.id,
        productId: order.productId,
        productTitle: isTip ? 'Tip' : order.productTitle,
      },
      buyerFirstName: buyer?.displayName?.split(' ')[0] ?? null,
      buyerId: order.userId,
      note: null,
    };
    await this.persist();
    if (isMembership || isPhysical) {
      // Their own mocks tell the seller (new_member, physical_order_new); R8 listens to this.
      await this.emit({ type: 'other_sale', sellerId, entryId: id });
      return;
    }
    if (isService) return; // the services mock tells the seller; R8 hears on release
    if (isTip) {
      await this.emit({
        type: 'tip',
        sellerId,
        entryId: id,
        orderId: order.id,
        netKobo: order.sellerNetKobo,
        buyerFirstName: this.db.entries[id]!.buyerFirstName,
      });
      return;
    }
    await this.emit({
      type: 'sale',
      sellerId,
      entryId: id,
      netKobo: order.sellerNetKobo,
      productTitle: order.productTitle,
      buyerFirstName: this.db.entries[id]!.buyerFirstName,
    });
  }

  // ── R5 hooks (the physical orders mock) ──────────────────────────────────

  /** The words on a held physical sale (e.g. with the auto-confirm date). */
  async setReleaseLabel(orderId: string, label: string) {
    await this.ensureLoaded();
    const s = this.saleOf(orderId);
    if (!s?.heldUntilConfirmed) return;
    s.releaseLabel = label;
    await this.persist();
  }

  /** Confirmed (buyer or automatic): the held sale becomes available now. Once only. */
  async releasePhysical(orderId: string) {
    await this.ensureLoaded();
    const s = this.saleOf(orderId);
    if (!s?.heldUntilConfirmed) return false;
    s.heldUntilConfirmed = false;
    s.releaseLabel = null;
    s.availableAt = this.now();
    await this.persist();
    await this.emit({ type: 'sale_released', sellerId: s.sellerId, orderId });
    return true;
  }

  /**
   * Refunded before release (declined, not accepted in time): the sale and its refund both
   * settle now, so they net to zero in "available" instead of waiting forever.
   */
  async refundPhysical(orderId: string) {
    await this.ensureLoaded();
    const s = this.saleOf(orderId);
    if (!s) return null;
    if (s.heldUntilConfirmed) {
      s.heldUntilConfirmed = false;
      s.releaseLabel = null;
      s.availableAt = this.now();
      await this.emit({ type: 'sale_released', sellerId: s.sellerId, orderId });
    }
    return this.recordRefund(orderId, 'refund');
  }

  // ── R9 hooks (the services mock) ─────────────────────────────────────────

  /** The words on a service sale in escrow (e.g. with the auto-release date). */
  async setEscrowLabel(orderId: string, label: string) {
    await this.ensureLoaded();
    const s = this.saleOf(orderId);
    if (!s?.inEscrow) return;
    s.releaseLabel = label;
    await this.persist();
  }

  /**
   * Approved (buyer) or the 72-hour timer ended: the service sale leaves escrow and is
   * available now (spec: services release after confirmation). Once only; false if it wasn't
   * in escrow (already released or refunded).
   */
  async releaseService(orderId: string) {
    await this.ensureLoaded();
    const s = this.saleOf(orderId);
    if (!s?.inEscrow) return false;
    s.inEscrow = false;
    s.releaseLabel = null;
    s.availableAt = this.now();
    await this.persist();
    // R8: a service earns referral commission now, never while the buyer could get it all back.
    await this.emit({ type: 'other_sale', sellerId: s.sellerId, entryId: s.id });
    return true;
  }

  /**
   * Refunded while in escrow (declined, late, no brief, dispute): the sale and its refund both
   * settle now, so they net to zero in "available". Never after release (that is a reversal).
   */
  async refundService(orderId: string, type: 'refund' | 'reversal' = 'refund') {
    await this.ensureLoaded();
    const s = this.saleOf(orderId);
    if (!s) return null;
    const held = !!s.inEscrow;
    if (held) {
      s.inEscrow = false;
      s.releaseLabel = null;
      s.availableAt = this.now();
    }
    const refund = await this.recordRefund(orderId, type);
    if (held && refund) {
      // The same instant, so the sale never counts as completed (R12 levels are permanent).
      s.availableAt = refund.availableAt;
      await this.persist();
    }
    return refund;
  }

  /** R9 tests and the admin view: is this order's sale still in escrow? */
  async escrowOf(orderId: string) {
    await this.ensureLoaded();
    const s = this.saleOf(orderId);
    return s ? { inEscrow: !!s.inEscrow, netKobo: s.netKobo, status: this.statusOf(s) } : null;
  }

  // ── R15 hook (the events mock) ───────────────────────────────────────────

  /**
   * A paid ticket order, once per order: the organiser's share waits in `event_proceeds` until
   * the event is settled (Part B). Never a sale for levels, referrals or seller analytics.
   */
  async recordTicketSales(
    sales: {
      orderId: string;
      eventId: string;
      organiserId: string;
      grossKobo: number;
      feeKobo: number;
      title: string;
      buyerId: string;
      /** Fixtures only: a time in the past. */
      at?: number;
    }[],
  ) {
    await this.ensureLoaded();
    const known = new Set(Object.values(this.db.entries).map((e) => e.order?.id));
    for (const s of sales) {
      if (known.has(s.orderId)) continue;
      if (
        ![s.grossKobo, s.feeKobo].every((k) => Number.isSafeInteger(k) && k >= 0) ||
        s.feeKobo > s.grossKobo
      ) {
        throw new Error(`Bad ticket amounts: ${s.orderId}`);
      }
      const buyer = await this.options.auth.findUserById(s.buyerId);
      const id = this.id('txn');
      const at = s.at ?? this.now();
      known.add(s.orderId);
      this.db.entries[id] = {
        id,
        sellerId: s.organiserId,
        type: 'ticket',
        grossKobo: s.grossKobo,
        feeKobo: s.feeKobo,
        netKobo: s.grossKobo - s.feeKobo,
        createdAt: at,
        availableAt: at + PHYSICAL_HELD_PLACEHOLDER_MS,
        inEscrow: true,
        releaseLabel: TICKET_HELD_LABEL,
        event: { eventId: s.eventId },
        payoutId: null,
        order: { id: s.orderId, productId: '', productTitle: s.title },
        buyerFirstName: buyer?.displayName?.split(' ')[0] ?? null,
        buyerId: s.buyerId,
        note: null,
      };
    }
    await this.persist();
  }

  /** One event's ticket money as recorded here (sums are the server's). */
  async eventMoney(eventId: string) {
    await this.ensureLoaded();
    const all = Object.values(this.db.entries).filter((e) => e.event?.eventId === eventId);
    const rows = all.filter((e) => !e.event!.part);
    const add = (list: Entry[], pick: (e: Entry) => number) =>
      list.reduce((n, e) => n + pick(e), 0);
    const part = (p: string) => all.filter((e) => e.event!.part === p);
    return {
      /** What buyers paid, before refunds. */
      grossKobo: add(
        rows.filter((e) => e.type === 'ticket'),
        (e) => e.grossKobo,
      ),
      refundsKobo: -add(
        rows.filter((e) => e.type !== 'ticket'),
        (e) => e.grossKobo,
      ),
      feeKobo: add(rows, (e) => e.feeKobo),
      netKobo: add(rows, (e) => e.netKobo),
      heldKobo: add(
        all.filter((e) => e.inEscrow),
        (e) => e.netKobo,
      ),
      earlyKobo: add(part('early'), (e) => e.netKobo),
      coveredKobo: add(part('cover'), (e) => e.netKobo),
    };
  }

  // ── R15 Part B: early payouts, the reserve and settling an event ──────────

  private eventEntry(
    organiserId: string,
    eventId: string,
    part: NonNullable<NonNullable<Entry['event']>['part']>,
    netKobo: number,
    note: string,
  ) {
    const id = this.id('txn');
    const now = this.now();
    const held = part === 'early_taken';
    this.db.entries[id] = {
      id,
      sellerId: organiserId,
      type: 'ticket',
      grossKobo: netKobo,
      feeKobo: 0,
      netKobo,
      createdAt: now,
      availableAt: held ? now + PHYSICAL_HELD_PLACEHOLDER_MS : now,
      ...(held ? { inEscrow: true, releaseLabel: TICKET_HELD_LABEL } : {}),
      event: { eventId, part },
      payoutId: null,
      order: null,
      buyerFirstName: null,
      note,
    };
  }
  /** What this person could be paid now: the ledger's `seller_available`. May be below zero. */
  private availableKobo(sellerId: string) {
    return this.sum(this.entriesOf(sellerId).filter((e) => this.bucketOf(e) === 'available'));
  }
  /**
   * E2: part of an event's held money, available now. Two entries: the amount that is available,
   * and the same amount taken out of what is held, so the total never changes. Once per id.
   */
  async addEarlyPayout(p: {
    id: string;
    eventId: string;
    organiserId: string;
    amountKobo: number;
    title: string;
  }) {
    await this.ensureLoaded();
    this.db.eventEarly ??= [];
    if (this.db.eventEarly.some((x) => x.id === p.id)) return false;
    const { heldKobo } = await this.eventMoney(p.eventId);
    const { balanceKobo, outstandingKobo } = await this.eventReserve();
    if (
      !Number.isSafeInteger(p.amountKobo) ||
      p.amountKobo <= 0 ||
      p.amountKobo > heldKobo ||
      outstandingKobo + p.amountKobo > balanceKobo
    )
      throw new Error(`Bad early payout: ${p.id}`);
    this.db.eventEarly.push({ id: p.id, eventId: p.eventId, kobo: p.amountKobo, closed: false });
    this.eventEntry(p.organiserId, p.eventId, 'early', p.amountKobo, `Early payout: ${p.title}`);
    this.eventEntry(
      p.organiserId,
      p.eventId,
      'early_taken',
      -p.amountKobo,
      `Paid early: ${p.title}`,
    );
    await this.persist();
    return true;
  }
  /**
   * The event is settled, or cancelled and refunded: what is left of its held money moves to
   * available. If money was paid early and refunds took more than what is left, the organiser's
   * other available money covers it; then Nexa's reserve does, and they owe that (E3).
   */
  async closeEvent(eventId: string, organiserId: string, title: string) {
    await this.ensureLoaded();
    const now = this.now();
    for (const e of Object.values(this.db.entries)) {
      if (e.event?.eventId !== eventId || !e.inEscrow) continue;
      // A bank is still deciding about this one: it stays where it is, with its own outcome.
      if (e.onHold) continue;
      e.inEscrow = false;
      e.releaseLabel = null;
      e.availableAt = now;
    }
    const early = (this.db.eventEarly ?? []).filter((x) => x.eventId === eventId && !x.closed);
    early.forEach((x) => (x.closed = true));
    const paid = early.reduce((n, x) => n + x.kobo, 0);
    const short = Math.min(paid, Math.max(0, -this.availableKobo(organiserId)));
    if (short > 0)
      this.eventEntry(organiserId, eventId, 'cover', short, `Covered by Nexa: ${title}`);
    await this.persist();
    return { coveredKobo: short };
  }
  private debtOf(userId: string) {
    return this.entriesOf(userId)
      .filter((e) => e.event?.part === 'cover' || e.event?.part === 'recovery')
      .reduce((n, e) => n + e.netKobo, 0);
  }
  /** What this organiser owes Nexa after a cancelled event. */
  async eventDebt(userId: string) {
    await this.ensureLoaded();
    return this.debtOf(userId);
  }
  async eventDebtors() {
    await this.ensureLoaded();
    const ids = new Set(
      Object.values(this.db.entries)
        .filter((e) => e.event?.part === 'cover')
        .map((e) => e.sellerId),
    );
    return [...ids].filter((id) => this.debtOf(id) > 0);
  }
  /** Takes what is owed out of what is available now. Never more than either. */
  async recoverEventDebt(userId: string) {
    await this.ensureLoaded();
    const kobo = Math.min(this.debtOf(userId), Math.max(0, this.availableKobo(userId)));
    if (kobo <= 0) return 0;
    const from = this.entriesOf(userId).find((e) => e.event?.part === 'cover')!;
    this.eventEntry(
      userId,
      from.event!.eventId,
      'recovery',
      -kobo,
      'Paid back to Nexa for a cancelled event',
    );
    await this.persist();
    return kobo;
  }
  /** Nexa's own money, set aside for E3. `limit`: what was put in; `balance`: what is left. */
  async eventReserve() {
    await this.ensureLoaded();
    const limitKobo = (this.db.eventReserve ?? []).reduce((n, m) => n + m.kobo, 0);
    const owedKobo = Object.values(this.db.entries)
      .filter((e) => e.event?.part === 'cover' || e.event?.part === 'recovery')
      .reduce((n, e) => n + e.netKobo, 0);
    const outstandingKobo = (this.db.eventEarly ?? [])
      .filter((x) => !x.closed)
      .reduce((n, x) => n + x.kobo, 0);
    return { limitKobo, balanceKobo: limitKobo - owedKobo, owedKobo, outstandingKobo };
  }
  async setEventReserve(limitKobo: number, at?: number) {
    await this.ensureLoaded();
    const now = (await this.eventReserve()).limitKobo;
    if (!Number.isSafeInteger(limitKobo) || limitKobo < 0) throw new Error('Bad reserve');
    if (limitKobo === now) return;
    this.db.eventReserve ??= [];
    this.db.eventReserve.push({
      id: `res_${this.db.eventReserve.length + 1}`,
      kobo: limitKobo - now,
      at: at ?? this.now(),
    });
    await this.persist();
  }
  /** E1: since when this person has had this payout account. */
  async payoutAccountSince(userId: string) {
    await this.ensureLoaded();
    return this.db.accounts[userId]?.verifiedAt ?? null;
  }

  // ── F9 hook (the notifications mock) ──────────────────────────────────────

  private eventListeners: ((e: EarningsEvent) => Promise<void> | void)[] = [];

  /** Sales, payouts and bank account changes, for the notification worker. */
  onEvent(listener: (e: EarningsEvent) => Promise<void> | void) {
    this.eventListeners.push(listener);
  }

  private async emit(e: EarningsEvent) {
    for (const listener of this.eventListeners) await listener(e);
  }

  // ── F8 hooks (the disputes mock) ──────────────────────────────────────────

  private saleOf(orderId: string) {
    return Object.values(this.db.entries).find(
      (e) =>
        (e.type === 'sale' ||
          e.type === 'tip' ||
          e.type === 'subscription' ||
          (e.type === 'ticket' && !e.event?.part)) &&
        e.order?.id === orderId,
    );
  }

  /**
   * A completed refund (or a lost chargeback): one negative entry for the order's sale,
   * never two, however often it is called. Releases any chargeback hold.
   */
  async recordRefund(orderId: string, type: 'refund' | 'reversal') {
    await this.ensureLoaded();
    const s = this.saleOf(orderId);
    if (!s) return null;
    s.onHold = false;
    const done = Object.values(this.db.entries).find(
      (e) => (e.type === 'refund' || e.type === 'reversal') && e.order?.id === orderId,
    );
    if (done) {
      await this.persist();
      return done;
    }
    const id = this.id('txn');
    const now = this.now(); // one reading: a tick between two would add a pending → available step
    const entry: Entry = {
      ...s,
      id,
      type,
      grossKobo: -s.grossKobo,
      feeKobo: -s.feeKobo,
      netKobo: -s.netKobo,
      createdAt: now,
      // A refund of a sale still in its hold period nets out inside "pending"; otherwise it
      // comes off what is available (or the next payout).
      availableAt: this.statusOf(s) === 'paid' ? now : Math.max(now, s.availableAt),
      payoutId: null,
      onHold: false,
      note:
        type === 'refund'
          ? 'Refunded to the buyer.'
          : 'Reversed: the buyer’s bank charged the payment back.',
    };
    this.db.entries[id] = entry;
    await this.persist();
    await this.emit({
      type: 'refund',
      sellerId: s.sellerId,
      orderId,
      paidOut: this.statusOf(s) === 'paid',
    });
    return entry;
  }

  /** Chargeback opened: hold the sale if it isn't paid out yet. Returns whether it is held. */
  async holdSale(orderId: string) {
    await this.ensureLoaded();
    const s = this.saleOf(orderId);
    if (!s || this.statusOf(s) === 'paid') return false;
    s.onHold = true;
    await this.persist();
    return true;
  }

  async releaseHold(orderId: string) {
    await this.ensureLoaded();
    const s = this.saleOf(orderId);
    if (s?.onHold) {
      s.onHold = false;
      await this.persist();
    }
  }

  /** Tests: the order's entries (sale, refund, reversal). */
  async entriesForOrder(orderId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.entries).filter((e) => e.order?.id === orderId);
  }

  // ── R8 hooks (the referral mock) ─────────────────────────────────────────

  /** A sale's facts for the referral mock (commission basis, completion, buyer). */
  async saleFacts(entryId: string) {
    await this.ensureLoaded();
    const s = this.db.entries[entryId];
    if (!s || (s.type !== 'sale' && s.type !== 'subscription')) return null;
    return {
      entryId: s.id,
      sellerId: s.sellerId,
      inEscrow: !!s.inEscrow,
      /** Only service sales ever have this set (true in escrow, false after). */
      service: s.inEscrow !== undefined,
      type: s.type,
      heldUntilConfirmed: !!s.heldUntilConfirmed,
      grossKobo: s.grossKobo,
      feeKobo: s.feeKobo,
      availableAt: s.availableAt,
      buyerId: s.buyerId ?? null,
      orderId: s.order?.id ?? null,
      productTitle: s.order?.productTitle ?? '',
      createdAt: s.createdAt,
    };
  }

  /** Every R8 entry of a person (referral or ambassador), with F7's status. */
  async r8EntriesOf(userId: string, type?: 'referral' | 'ambassador') {
    await this.ensureLoaded();
    return this.entriesOf(userId)
      .filter((e) => e.r8 && (!type || e.type === type))
      .map((e) => ({ id: e.id, type: e.type, amountKobo: e.netKobo, status: this.statusOf(e) }));
  }

  /**
   * Fixtures only (the referral mock's demo history): an already-paid payout covering these
   * R8 entries, on `paidAt`. Amount = the entries' total, so every figure still agrees.
   */
  async addPaidFixturePayout(userId: string, entryIds: string[], paidAt: number) {
    await this.ensureLoaded();
    const account = this.db.accounts[userId];
    const entries = entryIds.map((id) => this.db.entries[id]).filter((e): e is Entry => !!e);
    if (!account || entries.length === 0) return null;
    const id = this.id('pay');
    const amount = this.sum(entries);
    this.db.payouts[id] = {
      id,
      sellerId: userId,
      status: 'paid',
      amountKobo: amount,
      entryIds: entries.map((e) => e.id),
      scheduledFor: paidAt,
      paidAt,
      reference: `NXP-${id.slice(-6).toUpperCase()}`,
      bankName: account.bankName,
      accountNumberMasked: maskAccount(account.accountNumber),
      reason: null,
      attempts: 1,
      createdAt: paidAt - HOUR,
      plan: null,
      retryAt: null,
      history: [],
      version: 1,
      updatedAt: paidAt,
    };
    for (const e of entries) e.payoutId = id;
    await this.persist();
    return id;
  }

  /**
   * One R8 entry (a commission, its reversal or recovery, or approved ambassador pay). Amounts
   * come from the referral mock's rules; this only records them.
   */
  async addR8Entry(e: {
    userId: string;
    type: 'referral' | 'ambassador';
    amountKobo: number;
    availableAt: number;
    onHold: boolean;
    /** From a physical order: no date until the buyer confirms (`releaseR8`). */
    heldUntilConfirmed?: boolean;
    note: string;
    r8: NonNullable<Entry['r8']>;
    /** Fixtures only: a time in the past. */
    createdAt?: number;
  }) {
    await this.ensureLoaded();
    const id = this.id('txn');
    const at = e.createdAt ?? this.now();
    this.db.entries[id] = {
      id,
      sellerId: e.userId,
      type: e.type,
      grossKobo: e.amountKobo,
      feeKobo: 0,
      netKobo: e.amountKobo,
      createdAt: at,
      availableAt: Math.max(at, e.availableAt),
      payoutId: null,
      order: null,
      buyerFirstName: null,
      note: e.note,
      onHold: e.onHold,
      ...(e.heldUntilConfirmed ? { heldUntilConfirmed: true, releaseLabel: R8_HELD_LABEL } : {}),
      r8: { ...e.r8 },
    };
    await this.persist();
    return id;
  }

  /** The physical order behind an R8 entry settled: the entry follows it, now. */
  async releaseR8(id: string) {
    await this.ensureLoaded();
    const e = this.db.entries[id];
    if (!e?.r8 || !e.heldUntilConfirmed) return;
    e.heldUntilConfirmed = false;
    e.releaseLabel = null;
    e.availableAt = this.now();
    await this.persist();
  }

  /** An R8 entry's state: amount, status (F7's), when it is available, its payout. */
  async r8Entry(id: string) {
    await this.ensureLoaded();
    const e = this.db.entries[id];
    if (!e?.r8) return null;
    const payout = e.payoutId ? this.db.payouts[e.payoutId] : undefined;
    return {
      id: e.id,
      userId: e.sellerId,
      amountKobo: e.netKobo,
      status: this.statusOf(e),
      availableAt: e.availableAt,
      heldUntilConfirmed: !!e.heldUntilConfirmed,
      createdAt: e.createdAt,
      payoutId: e.payoutId,
      paidAt: payout?.status === 'paid' ? payout.paidAt : null,
      kind: e.r8.kind,
    };
  }

  /** Under review → held; approved → released. Never touches an entry already paid out. */
  async setR8Hold(id: string, hold: boolean) {
    await this.ensureLoaded();
    const e = this.db.entries[id];
    if (!e?.r8 || e.payoutId) return;
    e.onHold = hold;
    await this.persist();
  }

  /** Whether two people's payout accounts are the same bank account (fraud check, R8). */
  async sameBankAccount(a: string, b: string) {
    await this.ensureLoaded();
    const x = this.db.accounts[a];
    const y = this.db.accounts[b];
    return !!x && !!y && x.bankCode === y.bankCode && x.accountNumber === y.accountNumber;
  }

  // ── F12 Part C: ledger projection and the admin payout queue ─────────────

  /** Record what happened to a payout (history, version, time). */
  private touch(p: PayoutRecord, event: Omit<PayoutHistoryEvent, 'at'>) {
    p.history = [...(p.history ?? []), { ...event, at: this.now() }];
    p.version = (p.version ?? 1) + 1;
    p.updatedAt = this.now();
  }

  private bucketOf(e: Entry): Bucket {
    if (e.payoutId && this.db.payouts[e.payoutId]) return 'in_payout';
    if (e.onHold || e.inEscrow) return 'held';
    return e.availableAt <= this.now() ? 'available' : 'pending';
  }

  /**
   * Bring the journal up to date with the entries and payouts: one posting per change of state,
   * each with its own idempotency key, so running this again posts nothing new.
   */
  private syncLedger() {
    const j = this.journal;
    for (const f of this.db.campaignFunding) {
      j.post({
        at: f.at,
        kind: 'campaign_funding',
        key: `campaign_funding:${f.campaignId}`,
        description: `Campaign funded: ${f.title}`,
        lines: [
          {
            account: f.fromMarketing ? 'marketing_budget' : 'payments_clearing',
            sellerId: null,
            debit: f.budgetKobo + f.feeKobo,
            credit: 0,
          },
          { account: 'campaign_escrow', sellerId: f.ownerId, debit: 0, credit: f.budgetKobo },
          { account: 'platform_revenue', sellerId: null, debit: 0, credit: f.feeKobo },
        ],
        refs: { orderId: f.orderId, payoutId: null, adjustmentId: null, earningsEntryId: null },
      });
    }
    for (const r of this.db.campaignRefunds) {
      const f = this.db.campaignFunding.find((x) => x.campaignId === r.campaignId)!;
      j.post({
        at: r.at,
        kind: 'campaign_refund',
        key: `campaign_refund:${r.campaignId}`,
        description: `Campaign settled, unused budget returned: ${f.title}`,
        lines: [
          { account: 'campaign_escrow', sellerId: f.ownerId, debit: r.budgetKobo, credit: 0 },
          { account: 'platform_revenue', sellerId: null, debit: r.feeKobo, credit: 0 },
          {
            account: f.fromMarketing ? 'marketing_budget' : 'payments_clearing',
            sellerId: null,
            debit: 0,
            credit: r.budgetKobo + r.feeKobo,
          },
        ],
        refs: { orderId: f.orderId, payoutId: null, adjustmentId: null, earningsEntryId: null },
      });
    }
    const signed = (
      account: LedgerAccountKey,
      sellerId: string | null,
      amount: number,
      side: 'debit' | 'credit',
    ): LedgerLineRecord => {
      const pos = side === 'debit' ? amount >= 0 : amount < 0;
      const a = Math.abs(amount);
      return { account, sellerId, debit: pos ? a : 0, credit: pos ? 0 : a };
    };
    // R8: a referral commission sits in referral_payable until it is available (pending, or
    // held while the referral is reviewed); then it moves to the person's available balance.
    const accountOf = (e: Entry, b: Exclude<Bucket, 'in_payout'>): LedgerAccountKey =>
      e.type === 'referral' && b !== 'available'
        ? 'referral_payable'
        : e.event && b === 'held'
          ? 'event_proceeds'
          : // Nexa's own event: nobody to pay out, so its settled money is Nexa's.
            e.event && e.sellerId === 'nexa'
            ? 'platform_revenue'
            : BUCKET_ACCOUNT[b];
    const seller = (e: Entry, b: Exclude<Bucket, 'in_payout'>) => {
      const account = accountOf(e, b);
      return { account, sellerId: account === 'platform_revenue' ? null : e.sellerId };
    };
    const entries = Object.values(this.db.entries).sort(
      (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
    );
    for (const e of entries) {
      const refs = {
        orderId: e.order?.id ?? null,
        payoutId: null,
        adjustmentId: e.adjustmentId ?? null,
        earningsEntryId: e.id,
      };
      let cur = j.entryState.get(e.id);
      if (!cur) {
        const first: Exclude<Bucket, 'in_payout'> =
          // R15 money starts held; a refund starts where its sale was (held until settled).
          e.type === 'ticket' && !e.event?.part
            ? 'held'
            : e.event && e.inEscrow
              ? 'held'
              : e.event?.part === 'early_taken'
                ? 'held'
                : e.availableAt <= e.createdAt
                  ? 'available'
                  : 'pending';
        const from: Record<string, LedgerAccountKey> = {
          early: 'event_proceeds',
          cover: 'event_reserve',
          recovery: 'event_reserve',
        };
        const part = e.event?.part;
        const lines = part
          ? part === 'early_taken'
            ? // The `early` entry already took it out of the proceeds: nothing to post yet.
              []
            : [
                signed(from[part]!, part === 'early' ? e.sellerId : null, e.netKobo, 'debit'),
                signed('seller_available', e.sellerId, e.netKobo, 'credit'),
              ]
          : e.type === 'adjustment' || e.type === 'airdrop' || e.type === 'ambassador'
            ? [
                signed(e.counterAccount ?? 'marketing_budget', null, e.netKobo, 'debit'),
                signed(BUCKET_ACCOUNT[first], e.sellerId, e.netKobo, 'credit'),
              ]
            : e.type === 'campaign'
              ? // The clipper is paid out of the owner's escrow (R14); a reversal puts it back.
                [
                  signed('campaign_escrow', e.campaign!.ownerId, e.netKobo, 'debit'),
                  signed(BUCKET_ACCOUNT[first], e.sellerId, e.netKobo, 'credit'),
                ]
              : e.type === 'referral'
                ? // The commission is paid out of Nexa's fee (R8 decision 1).
                  [
                    signed('platform_revenue', null, e.netKobo, 'debit'),
                    signed(accountOf(e, first), e.sellerId, e.netKobo, 'credit'),
                  ]
                : [
                    signed('payments_clearing', null, e.grossKobo, 'debit'),
                    signed('platform_revenue', null, e.feeKobo, 'credit'),
                    signed(accountOf(e, first), e.sellerId, e.netKobo, 'credit'),
                  ];
        const kinds = {
          early: 'event_early_payout',
          cover: 'event_cover',
          recovery: 'event_recovery',
        } as const;
        if (lines.length)
          j.post({
            at: e.createdAt,
            kind:
              part && part !== 'early_taken'
                ? kinds[part]
                : e.event && e.type !== 'ticket'
                  ? 'ticket_refund'
                  : e.type,
            key: e.adjustmentId
              ? `adjustment:${e.adjustmentId}`
              : e.airdropKey
                ? `airdrop:${e.airdropKey}`
                : `${e.type}:${e.id}`,
            description:
              e.type === 'ticket'
                ? part
                  ? (e.note ?? '')
                  : `Tickets: ${e.order?.productTitle ?? ''}`
                : e.type === 'sale'
                  ? `Sale${e.order ? `: ${e.order.productTitle}` : ''}`
                  : e.type === 'tip'
                    ? 'Tip received'
                    : e.type === 'subscription'
                      ? `Membership payment${e.order ? `: ${e.order.productTitle}` : ''}`
                      : e.type === 'refund'
                        ? `Refund to the buyer${e.order ? `: ${e.order.productTitle}` : ''}`
                        : e.type === 'reversal'
                          ? `Chargeback lost${e.order ? `: ${e.order.productTitle}` : ''}`
                          : e.type === 'referral'
                            ? `Referral ${e.netKobo < 0 ? 'reversal' : 'commission'}: ${e.note ?? ''}`.trim()
                            : e.type === 'ambassador'
                              ? `Ambassador pay: ${e.note ?? ''}`.trim()
                              : e.type === 'airdrop'
                                ? (e.note ?? 'Nexa airdrop')
                                : e.type === 'campaign'
                                  ? `${e.note ?? 'Campaign'}${e.netKobo < 0 ? ' (cancelled)' : ''}`
                                  : `Adjustment: ${e.note ?? ''}`.trim(),
            lines,
            refs,
          });
        cur = first;
      }
      const target = this.bucketOf(e);
      if (cur === target || cur === 'in_payout') {
        j.entryState.set(e.id, cur);
        continue;
      }
      const n = (k: string) => {
        let i = 0;
        while (j.has(`${k}:${e.id}:${i}`)) i++;
        return `${k}:${e.id}:${i}`;
      };
      const move = (
        from: Exclude<Bucket, 'in_payout'>,
        to: Exclude<Bucket, 'in_payout'>,
        kind: 'release' | 'hold' | 'hold_release',
        at: number,
        description: string,
      ) =>
        // Same account (a referral moving between pending and held): nothing to post.
        accountOf(e, from) === accountOf(e, to)
          ? null
          : j.post({
              at,
              kind,
              key: kind === 'release' ? `release:${e.id}` : n(kind),
              description,
              lines: transfer(seller(e, from), seller(e, to), e.netKobo),
              refs,
            });
      const released = 'Hold period over: available for payout';
      const holdReleased = e.r8
        ? 'Referral review approved'
        : e.event
          ? 'Event settled or cancelled: released'
          : 'Chargeback hold released';
      const holdWhy = e.r8
        ? 'Held: the referral is being reviewed'
        : 'Held: the buyer’s bank disputed the payment';
      if (target === 'in_payout') {
        if (cur === 'pending') move('pending', 'available', 'release', e.availableAt, released);
        if (cur === 'held') {
          move('held', 'available', 'hold_release', this.now(), holdReleased);
        }
      } else if (cur === 'held') {
        move('held', target, 'hold_release', this.now(), holdReleased);
      } else if (target === 'held') {
        move(cur, 'held', 'hold', this.now(), holdWhy);
      } else {
        move(cur, target, 'release', Math.min(e.availableAt, this.now()), released);
      }
      j.entryState.set(e.id, target);
    }
    const payouts = Object.values(this.db.payouts).sort(
      (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
    );
    for (const p of payouts) {
      const refs = { orderId: null, payoutId: p.id, adjustmentId: null, earningsEntryId: null };
      if (!j.payoutState.get(p.id)) {
        j.post({
          at: p.createdAt,
          kind: 'payout_sent',
          key: `payout_sent:${p.id}`,
          description: `Payout ${p.reference} created for ${p.bankName} ${p.accountNumberMasked}`,
          lines: transfer(
            { account: 'seller_available', sellerId: p.sellerId },
            { account: 'payouts_clearing', sellerId: p.sellerId },
            p.amountKobo,
          ),
          refs,
        });
        j.payoutState.set(p.id, 'open');
      }
      if (p.status === 'paid' && j.payoutState.get(p.id) === 'open') {
        j.post({
          at: p.paidAt ?? this.now(),
          kind: 'payout_paid',
          key: `payout_paid:${p.id}`,
          description: `Payout ${p.reference} confirmed by the bank`,
          lines: transfer(
            { account: 'payouts_clearing', sellerId: p.sellerId },
            { account: 'payments_clearing', sellerId: null },
            p.amountKobo,
          ),
          refs,
        });
        j.payoutState.set(p.id, 'paid');
      }
    }
    for (const m of this.db.eventReserve ?? []) {
      j.post({
        at: m.at,
        kind: 'event_reserve',
        key: `event_reserve:${m.id}`,
        description: m.kobo > 0 ? 'Set aside to cover early payouts' : 'Reserve made smaller',
        lines: [
          signed('marketing_budget', null, m.kobo, 'debit'),
          signed('event_reserve', null, m.kobo, 'credit'),
        ],
        refs: { orderId: null, payoutId: null, adjustmentId: null, earningsEntryId: null },
      });
    }
    for (const a of this.db.platformAdjustments ?? []) {
      j.post({
        at: a.at,
        kind: 'adjustment',
        key: `adjustment:${a.id}`,
        description: `Adjustment: ${a.note}`,
        lines: [
          { account: a.debit, sellerId: null, debit: a.amountKobo, credit: 0 },
          { account: a.credit, sellerId: null, debit: 0, credit: a.amountKobo },
        ],
        refs: { orderId: null, payoutId: null, adjustmentId: a.id, earningsEntryId: null },
      });
    }
  }

  /** The journal, up to date (admin ledger explorer, metrics and tests). */
  async ledger() {
    await this.ensureLoaded();
    for (const id of new Set(Object.values(this.db.payouts).map((p) => p.sellerId))) {
      await this.advancePayouts(id);
    }
    this.syncLedger();
    return this.journal;
  }

  /** R14: a verified campaign payment, once per campaign, posted to the campaign escrow. */
  async recordCampaignFunding(f: Omit<CampaignFunding, 'at'> & { at?: number }) {
    await this.ensureLoaded();
    if (this.db.campaignFunding.some((x) => x.campaignId === f.campaignId)) return false;
    if (![f.budgetKobo, f.feeKobo].every((k) => Number.isSafeInteger(k) && k >= 0)) {
      throw new Error(`Bad campaign amounts: ${f.campaignId}`);
    }
    this.db.campaignFunding.push({ ...f, at: f.at ?? this.now() });
    await this.persist();
    return true;
  }

  /**
   * R14: a checked post's pay, once per post. Pending until the hold ends, then paid with the
   * weekly payout. Not a sale: no order, no buyer, no fee, no Earner credit (D10).
   */
  async addCampaignPay(p: {
    userId: string;
    campaignId: string;
    submissionId: string;
    ownerId: string;
    amountKobo: number;
    title: string;
    availableAt: number;
    /** Fixtures only: a time in the past. */
    at?: number;
  }) {
    await this.ensureLoaded();
    const before = this.payOfPost(p.submissionId);
    if (before) return before.id;
    if (!Number.isSafeInteger(p.amountKobo) || p.amountKobo <= 0)
      throw new Error(`Bad campaign pay: ${p.submissionId}`);
    return this.campaignEntry(p, p.amountKobo, false);
  }

  /** The reversal of a voided post's pay, back into the escrow. Only while it is on hold. */
  async voidCampaignPay(submissionId: string) {
    await this.ensureLoaded();
    const e = this.payOfPost(submissionId);
    if (!e || e.payoutId || e.availableAt <= this.now() || this.isVoidedPost(submissionId))
      return false;
    const { campaignId, ownerId } = e.campaign!;
    await this.campaignEntry(
      {
        userId: e.sellerId,
        campaignId,
        submissionId,
        ownerId,
        title: (e.note ?? '').replace(/^Campaign: /, ''),
        availableAt: e.availableAt,
      },
      -e.netKobo,
      true,
    );
    return true;
  }

  private payOfPost(submissionId: string) {
    return Object.values(this.db.entries).find(
      (e) => e.campaign?.submissionId === submissionId && !e.campaign.reversal,
    );
  }

  private async campaignEntry(
    p: {
      userId: string;
      campaignId: string;
      submissionId: string;
      ownerId: string;
      title: string;
      availableAt: number;
      at?: number;
    },
    amountKobo: number,
    reversal: boolean,
  ) {
    const id = this.id('txn');
    const at = p.at ?? this.now();
    this.db.entries[id] = {
      id,
      sellerId: p.userId,
      type: 'campaign',
      grossKobo: amountKobo,
      feeKobo: 0,
      netKobo: amountKobo,
      createdAt: at,
      availableAt: Math.max(at, p.availableAt),
      payoutId: null,
      order: null,
      buyerFirstName: null,
      note: `Campaign: ${p.title}`,
      campaign: {
        campaignId: p.campaignId,
        submissionId: p.submissionId,
        ownerId: p.ownerId,
        reversal,
      },
    };
    await this.persist();
    return id;
  }

  /** A post's pay: F7's status, and whether it reached the bank. */
  async campaignPayState(submissionId: string) {
    await this.ensureLoaded();
    const e = this.payOfPost(submissionId);
    if (!e) return null;
    await this.advancePayouts(e.sellerId);
    const payout = e.payoutId ? this.db.payouts[e.payoutId] : undefined;
    return {
      entryId: e.id,
      amountKobo: e.netKobo,
      availableAt: e.availableAt,
      paidAt: payout?.status === 'paid' ? (payout.paidAt ?? null) : null,
    };
  }

  /** The unused budget and fee share go back, once, when a campaign settles. */
  async recordCampaignRefund(r: Omit<CampaignRefundRecord, 'at'> & { at?: number }) {
    await this.ensureLoaded();
    const f = this.db.campaignFunding.find((x) => x.campaignId === r.campaignId);
    if (!f || this.db.campaignRefunds.some((x) => x.campaignId === r.campaignId)) return false;
    const { paidKobo } = this.campaignMoneyNow(r.campaignId);
    const whole = [r.budgetKobo, r.feeKobo].every((k) => Number.isSafeInteger(k) && k >= 0);
    // Never more than what is left: the last guard before money leaves the escrow.
    if (!whole || r.budgetKobo > f.budgetKobo - paidKobo || r.feeKobo > f.feeKobo)
      throw new Error(`Bad campaign refund: ${r.campaignId}`);
    this.db.campaignRefunds.push({ ...r, at: r.at ?? this.now() });
    await this.persist();
    return true;
  }

  private campaignMoneyNow(campaignId: string) {
    const entries = Object.values(this.db.entries)
      .filter((e) => e.campaign?.campaignId === campaignId)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    return {
      funding: this.db.campaignFunding.find((f) => f.campaignId === campaignId) ?? null,
      refund: this.db.campaignRefunds.find((r) => r.campaignId === campaignId) ?? null,
      pay: entries.map((e) => ({
        id: e.id,
        submissionId: e.campaign!.submissionId,
        amountKobo: e.netKobo,
        at: e.createdAt,
      })),
      paidKobo: this.sum(entries),
    };
  }
  /** One campaign's money as recorded here: what its statement is made from. */
  async campaignMoney(campaignId: string) {
    await this.ensureLoaded();
    return this.campaignMoneyNow(campaignId);
  }

  /** Every seller that has entries or payouts (the explorer's seller filter). */
  async ledgerSellerIds() {
    await this.ensureLoaded();
    return [
      ...new Set([
        ...Object.values(this.db.entries).map((e) => e.sellerId),
        ...Object.values(this.db.payouts).map((p) => p.sellerId),
      ]),
    ];
  }

  /** Every payout, after the clock has moved them on (admin queue). Copies. */
  async adminPayouts() {
    await this.ledger();
    return Object.values(this.db.payouts).map((p) => ({ ...p, history: [...(p.history ?? [])] }));
  }

  /** One payout and the entries it covers, as the seller sees them (admin detail). */
  async adminPayout(id: string) {
    await this.ledger();
    const p = this.db.payouts[id];
    if (!p) return null;
    return {
      record: { ...p, history: [...(p.history ?? [])] },
      entries: p.entryIds.map((eid) => this.txView(this.db.entries[eid]!)),
    };
  }

  /** Which admin actions fit a payout's state (the role is checked by the admin server). */
  payoutActionsFor(p: Pick<PayoutRecord, 'status' | 'paused' | 'frozenBy' | 'sellerId'>) {
    const open = p.status !== 'paid';
    const minor = this.minor(p.sellerId);
    return {
      pause: p.status === 'scheduled' && !p.paused,
      resume: p.status === 'scheduled' && !!p.paused,
      // R7-1: never a way to pay an under-18.
      retry:
        !minor &&
        (p.status === 'failed' ||
          p.status === 'retrying' ||
          (p.status === 'frozen' && p.frozenBy !== 'admin')),
      freeze: open && p.status !== 'frozen',
      unfreeze: p.status === 'frozen' && p.frozenBy === 'admin',
    };
  }

  /**
   * F12 Part C: pause, resume, retry, freeze or unfreeze. Returns the payout, or the error the
   * admin server sends (it has already checked the role, reason and version).
   */
  async adminPayoutAction(
    id: string,
    action: AdminPayoutActionName,
    by: AdminActor,
    note: string,
  ): Promise<
    { payout: PayoutRecord } | { error: { status: number; code: string; message: string } }
  > {
    await this.ledger();
    const p = this.db.payouts[id];
    if (!p)
      return {
        error: { status: 404, code: 'NOT_FOUND', message: 'We couldn’t find that payout.' },
      };
    if (action === 'retry' && this.minor(p.sellerId)) {
      return {
        error: {
          status: 409,
          code: 'PAYOUT_REQUIRES_ADULT',
          message: 'This seller is under 18. Payouts wait for a parent or guardian’s details.',
        },
      };
    }
    const allowed = this.payoutActionsFor(p);
    const invalid = (message: string) => ({
      error: { status: 409, code: 'INVALID_STATE', message },
    });
    if (!allowed[action]) {
      return invalid(
        {
          pause: 'Only a scheduled payout that isn’t paused can be paused.',
          resume: 'This payout isn’t paused.',
          retry:
            'Only a failed or retrying payout, or one frozen after failed attempts, can be retried.',
          freeze: 'This payout is already paid or frozen.',
          unfreeze:
            'Only a payout frozen from the panel can be unfrozen. Use Retry for one frozen after failed attempts.',
        }[action],
      );
    }
    if (action === 'retry' && this.db.payoutsDisabled) {
      return {
        error: {
          status: 409,
          code: 'PAYOUTS_DISABLED',
          message: 'Payouts are switched off (kill switch). Switch them on to retry.',
        },
      };
    }
    if (action === 'pause') {
      p.paused = true;
      p.notice = PAUSED_NOTICE;
      this.touch(p, { action: 'paused', by, note });
    } else if (action === 'resume') {
      p.paused = false;
      p.notice = null;
      this.touch(p, { action: 'resumed', by, note });
    } else if (action === 'freeze') {
      p.beforeFreeze = { status: p.status, paused: !!p.paused };
      p.status = 'frozen';
      p.frozenBy = 'admin';
      p.notice = ADMIN_FROZEN_NOTICE;
      this.touch(p, { action: 'frozen', by, note });
    } else if (action === 'unfreeze') {
      const before = p.beforeFreeze ?? { status: 'scheduled' as const, paused: false };
      p.status = before.status;
      p.paused = before.paused;
      p.frozenBy = null;
      p.beforeFreeze = null;
      p.notice = before.paused ? PAUSED_NOTICE : null;
      this.touch(p, { action: 'unfrozen', by, note });
    } else {
      // retry: the mock bank accepts a manual retry.
      p.attempts += 1;
      p.status = 'paid';
      p.paidAt = this.now();
      p.frozenBy = null;
      p.plan = null;
      p.retryAt = null;
      p.notice = null;
      p.reason = 'Paid on a retry by our team.';
      this.touch(p, { action: 'retried', by, note });
      this.touch(p, { action: 'paid', by: null, note: null });
      await this.emit({
        type: 'payout_paid',
        sellerId: p.sellerId,
        payoutId: p.id,
        amountKobo: p.amountKobo,
      });
    }
    await this.persist();
    return { payout: { ...p, history: [...(p.history ?? [])] } };
  }

  /**
   * F12 Part C: post an approved adjustment, once (idempotent on its id). A seller side becomes
   * an "Adjustment" entry in their Earnings (available at once, in the next payout). Refuses to
   * take a seller's available balance below zero.
   */
  async applyAdjustment(a: {
    id: string;
    debit: { account: LedgerAccountKey; sellerId: string | null };
    credit: { account: LedgerAccountKey; sellerId: string | null };
    amountKobo: number;
    sellerNote: string | null;
    reason: string;
  }): Promise<
    { postingKey: string } | { error: { status: number; code: string; message: string } }
  > {
    const j = await this.ledger();
    const key = `adjustment:${a.id}`;
    if (j.has(key)) return { postingKey: key };
    const sellerSide =
      a.debit.account === 'seller_available'
        ? { side: 'debit' as const, sellerId: a.debit.sellerId!, other: a.credit.account }
        : a.credit.account === 'seller_available'
          ? { side: 'credit' as const, sellerId: a.credit.sellerId!, other: a.debit.account }
          : null;
    if (sellerSide) {
      if (
        sellerSide.side === 'debit' &&
        j.balance('seller_available', sellerSide.sellerId) < a.amountKobo
      ) {
        return {
          error: {
            status: 409,
            code: 'INSUFFICIENT_BALANCE',
            message: 'This would take the seller’s available balance below zero.',
          },
        };
      }
      const net = sellerSide.side === 'credit' ? a.amountKobo : -a.amountKobo;
      const id = this.id('txn');
      const now = this.now(); // one reading: available at once, never a moment in "pending"
      this.db.entries[id] = {
        id,
        sellerId: sellerSide.sellerId,
        type: 'adjustment',
        grossKobo: net,
        feeKobo: 0,
        netKobo: net,
        createdAt: now,
        availableAt: now,
        payoutId: null,
        order: null,
        buyerFirstName: null,
        note: a.sellerNote ?? 'Adjustment by Nexa',
        adjustmentId: a.id,
        counterAccount: sellerSide.other,
      };
    } else {
      this.db.platformAdjustments = [
        ...(this.db.platformAdjustments ?? []),
        {
          id: a.id,
          debit: a.debit.account,
          credit: a.credit.account,
          amountKobo: a.amountKobo,
          at: this.now(),
          note: a.reason,
        },
      ];
    }
    await this.persist();
    return { postingKey: key };
  }

  /**
   * R12: money from the marketing budget to one seller, once per airdrop and seller. It is an
   * `airdrop` entry: no buyer, no order, no fee, available at once, never a sale.
   */
  async applyAirdrop(a: {
    id: string;
    sellerId: string;
    amountKobo: number;
    note: string;
    at: number;
  }) {
    await this.ensureLoaded();
    const airdropKey = `${a.id}:${a.sellerId}`;
    if (Object.values(this.db.entries).some((e) => e.airdropKey === airdropKey)) return;
    const id = this.id('txn');
    this.db.entries[id] = {
      id,
      sellerId: a.sellerId,
      type: 'airdrop',
      grossKobo: a.amountKobo,
      feeKobo: 0,
      netKobo: a.amountKobo,
      createdAt: a.at,
      availableAt: a.at,
      payoutId: null,
      order: null,
      buyerFirstName: null,
      note: a.note,
      airdropKey,
      counterAccount: 'marketing_budget',
    };
    await this.persist();
  }

  /** F12 Part C metrics: payouts by status now. */
  async payoutCounts() {
    await this.ledger();
    const counts: Record<PayoutStatus, number> = {
      scheduled: 0,
      processing: 0,
      paid: 0,
      failed: 0,
      retrying: 0,
      frozen: 0,
    };
    for (const p of Object.values(this.db.payouts)) counts[p.status] += 1;
    return counts;
  }

  // ── Dev settings tools (not API endpoints) ────────────────────────────────

  async advanceDays(days: number) {
    await this.advanceTime(days * DAY);
  }

  /** Dev: move the clock by any amount (R9 "the buyer stays silent"). */
  async advanceTime(ms: number) {
    await this.ensureLoaded();
    this.db.offsetMs += ms;
    await this.persist();
  }

  private tickers: (() => Promise<void>)[] = [];

  /** R9: timers kept by other mocks (escrow auto-release) run before a seller reads earnings. */
  addTicker(ticker: () => Promise<void>) {
    this.tickers.push(ticker);
  }

  async setPayoutsDisabled(disabled: boolean) {
    await this.ensureLoaded();
    this.db.payoutsDisabled = disabled;
    await this.persist();
  }

  /** Onboarding checklist: payout account, sales and paid payouts (server state only). */
  async setupFacts(sellerId: string) {
    await this.ensureLoaded();
    await this.advancePayouts(sellerId);
    return {
      hasAccount: !!this.db.accounts[sellerId],
      sales: Object.values(this.db.entries).filter(
        (e) => e.sellerId === sellerId && e.type === 'sale',
      ).length,
      paidPayouts: this.payoutsOf(sellerId).filter((p) => p.status === 'paid').length,
    };
  }

  /** Admin (F12): a seller's sales count (sale entries). */
  async salesCountOf(sellerId: string) {
    await this.ensureLoaded();
    return Object.values(this.db.entries).filter(
      (e) => e.sellerId === sellerId && e.type === 'sale',
    ).length;
  }

  /** Admin (F12) only: the payout account incl. the full number, for an audited reveal. */
  async adminPayoutAccount(sellerId: string) {
    await this.ensureLoaded();
    const a = this.db.accounts[sellerId];
    return a
      ? { bankName: a.bankName, accountNumber: a.accountNumber, accountName: a.accountName }
      : null;
  }

  /** F13 (deletion blockers): a payout that is still on its way, if any. */
  async openPayout(sellerId: string) {
    await this.ensureLoaded();
    await this.advancePayouts(sellerId);
    const p = this.payoutsOf(sellerId).find((x) =>
      ['scheduled', 'processing', 'failed', 'retrying', 'frozen'].includes(x.status),
    );
    return p ? { id: p.id, amountKobo: p.amountKobo, status: p.status } : null;
  }

  async payoutsDisabled() {
    await this.ensureLoaded();
    return this.db.payoutsDisabled;
  }

  /**
   * Tests and Dev settings (F12 Part C): create next week's payout as scheduled (not sent yet),
   * covering what the summary's next payout says, so the team can pause or freeze it.
   */
  async scheduleTestPayout(sellerId: string, inDays = 2) {
    await this.ensureLoaded();
    await this.advancePayouts(sellerId);
    const plan = this.plan(sellerId);
    const account = this.db.accounts[sellerId];
    if (!plan.next || !account) return null;
    const id = this.id('pyt');
    const p: PayoutRecord = {
      id,
      sellerId,
      status: 'scheduled',
      amountKobo: plan.next.amountKobo,
      entryIds: plan.next.entryIds,
      scheduledFor: this.now() + inDays * DAY,
      paidAt: null,
      reference: `NXP-${id.slice(4).toUpperCase()}`,
      bankName: account.bankName,
      accountNumberMasked: maskAccount(account.accountNumber),
      reason: null,
      attempts: 0,
      createdAt: this.now(),
      plan: null,
      retryAt: null,
      history: [{ at: this.now(), action: 'created', by: null, note: null }],
      version: 1,
      updatedAt: this.now(),
    };
    this.db.payouts[id] = p;
    for (const eid of p.entryIds) this.db.entries[eid]!.payoutId = id;
    await this.persist();
    return this.payoutView(p);
  }

  /**
   * "Run weekly payout" for one seller, now. Covers exactly what the summary's next payout
   * says. Returns the payout, or the reason there was none.
   */
  async runPayout(
    sellerId: string,
    outcome: PayoutRunOutcome,
  ): Promise<{ payout: Payout | null; reason: NoPayoutReason | null; message: string | null }> {
    await this.ensureLoaded();
    await this.advancePayouts(sellerId);
    const plan = this.plan(sellerId);
    const open = this.payoutsOf(sellerId).find((p) =>
      ['scheduled', 'processing', 'failed', 'retrying'].includes(p.status),
    );
    if (this.minor(sellerId) && open?.status !== 'processing') {
      return { payout: null, reason: plan.reason, message: plan.message };
    }
    if (open) {
      // Let a waiting retry happen now.
      open.retryAt = this.now();
      if (open.status === 'failed') open.status = 'retrying';
      await this.advancePayouts(sellerId);
      return { payout: this.payoutView(open), reason: null, message: null };
    }
    if (!plan.next) return { payout: null, reason: plan.reason, message: plan.message };
    const account = this.db.accounts[sellerId]!;
    const id = this.id('pyt');
    const p: PayoutRecord = {
      id,
      sellerId,
      status: outcome === 'paid' ? 'paid' : 'failed',
      amountKobo: plan.next.amountKobo,
      entryIds: plan.next.entryIds,
      scheduledFor: this.now(),
      paidAt: outcome === 'paid' ? this.now() : null,
      reference: `NXP-${id.slice(4).toUpperCase()}`,
      bankName: account.bankName,
      accountNumberMasked: maskAccount(account.accountNumber),
      reason:
        outcome === 'paid'
          ? null
          : 'The bank returned the payment: the account is closed or blocked.',
      attempts: 1,
      createdAt: this.now(),
      plan:
        outcome === 'paid'
          ? null
          : outcome === 'failed_then_paid'
            ? 'retry_succeeds'
            : 'retry_fails',
      retryAt: outcome === 'paid' ? null : this.now() + DAY,
      history: [
        { at: this.now(), action: 'created', by: null, note: null },
        { at: this.now(), action: 'sent', by: null, note: null },
        outcome === 'paid'
          ? { at: this.now(), action: 'paid', by: null, note: null }
          : {
              at: this.now(),
              action: 'returned',
              by: null,
              note: 'The bank returned the payment: the account is closed or blocked.',
            },
      ],
      version: 1,
      updatedAt: this.now(),
    };
    this.db.payouts[id] = p;
    for (const eid of p.entryIds) this.db.entries[eid]!.payoutId = id;
    await this.persist();
    await this.emit({
      type: p.status === 'paid' ? 'payout_paid' : 'payout_failed',
      sellerId,
      payoutId: id,
      amountKobo: p.amountKobo,
    });
    return { payout: this.payoutView(p), reason: null, message: null };
  }

  /** Tests: the raw totals behind the summary (the consistency check). */
  async rawTotals(sellerId: string) {
    await this.ensureLoaded();
    await this.advancePayouts(sellerId);
    return {
      entriesNet: this.sum(this.entriesOf(sellerId)),
      paidPayouts: this.payoutsOf(sellerId)
        .filter((p) => p.status === 'paid')
        .reduce((t, p) => t + p.amountKobo, 0),
    };
  }

  /** Tests (F13): give a seller a payout account without the resolve/step-up flow. */
  async addTestAccount(sellerId: string, accountName: string) {
    await this.ensureLoaded();
    const bank = bankFixtures[0]!;
    this.db.accounts[sellerId] = {
      bankCode: bank.code,
      bankName: bank.name,
      accountName,
      accountNumber: '0123456789',
      verifiedAt: this.now(),
      payoutsHeldUntil: null,
      changes: [],
    };
    await this.persist();
  }

  /** Tests: add a sale for a seller (the consistency property test). */
  async addTestSale(
    sellerId: string,
    grossKobo: number,
    /** R8 tests: tell the listeners (like a real sale), with an order and a buyer. */
    opts: { emit?: boolean; buyerId?: string } = {},
  ) {
    await this.ensureLoaded();
    const fee = platformFeeKobo(grossKobo);
    const id = this.id('txn');
    this.db.entries[id] = {
      id,
      sellerId,
      type: 'sale',
      grossKobo,
      feeKobo: fee,
      netKobo: grossKobo - fee,
      createdAt: this.now(),
      availableAt: this.now() + DIGITAL_HOLD_DAYS * DAY,
      payoutId: null,
      order: opts.emit
        ? { id: `ord_test_${id}`, productId: 'prd_test', productTitle: 'Test product' }
        : null,
      buyerFirstName: 'Test',
      buyerId: opts.buyerId ?? null,
      note: null,
    };
    if (opts.emit) {
      await this.persist();
      await this.emit({
        type: 'sale',
        sellerId,
        entryId: id,
        netKobo: grossKobo - fee,
        productTitle: 'Test product',
        buyerFirstName: 'Test',
      });
    }
    return id;
  }

  /** Tests: refund an existing sale (F8 will do this for real). */
  async addTestRefund(entryId: string) {
    await this.ensureLoaded();
    const s = this.db.entries[entryId];
    if (!s) return;
    const id = this.id('txn');
    const now = this.now();
    this.db.entries[id] = {
      ...s,
      id,
      type: 'refund',
      grossKobo: -s.grossKobo,
      feeKobo: -s.feeKobo,
      netKobo: -s.netKobo,
      createdAt: now,
      availableAt: now,
      payoutId: null,
      note: 'Refunded to the buyer.',
    };
  }
}

// ── R6: Kemi Threads (fixtures/kemi.ts) ─────────────────────────────────────

const isKemiId = (id: string) => id.startsWith('txn_k') || id.startsWith('pyt_k');

function pick<T>(record: Record<string, T>, keep: (key: string) => boolean): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => keep(k)));
}

/** Kemi's sale and refund entries, bank account and weekly payouts of what was released. */
function addKemiHistory(db: Db, start: number) {
  let n = 0;
  const nextId = () => `txn_k${(n++).toString(36).padStart(4, '0')}`;
  for (const e of kemiEntries(start, nextId)) db.entries[e.id] = e;
  db.accounts[KEMI_USER_ID] = {
    ...KEMI_ACCOUNT,
    verifiedAt: start - 370 * DAY,
    payoutsHeldUntil: null,
    changes: [],
  };
  const masked = `•••• ${KEMI_ACCOUNT.accountNumber.slice(-4)}`;
  let payoutAt = nextPayoutDate(start - 365 * DAY);
  let k = 0;
  while (payoutAt < start - 7 * DAY) {
    const due = Object.values(db.entries).filter(
      (e) =>
        e.sellerId === KEMI_USER_ID &&
        !e.payoutId &&
        !e.heldUntilConfirmed &&
        e.availableAt <= payoutAt,
    );
    const amount = due.reduce((sum, e) => sum + e.netKobo, 0);
    if (amount >= MINIMUM_PAYOUT_KOBO) {
      const id = `pyt_k${(k++).toString(36).padStart(4, '0')}`;
      const paidAt = payoutAt + 2 * HOUR;
      db.payouts[id] = {
        id,
        sellerId: KEMI_USER_ID,
        status: 'paid',
        amountKobo: amount,
        entryIds: due.map((e) => e.id),
        scheduledFor: payoutAt,
        paidAt,
        reference: `NXP-${id.slice(4).toUpperCase()}-${String(k).padStart(3, '0')}`,
        bankName: KEMI_ACCOUNT.bankName,
        accountNumberMasked: masked,
        reason: null,
        attempts: 1,
        createdAt: payoutAt,
        plan: null,
        retryAt: null,
        history: [
          { at: payoutAt, action: 'created', by: null, note: null },
          { at: paidAt, action: 'paid', by: null, note: null },
        ],
      };
      for (const e of due) e.payoutId = id;
    }
    payoutAt += 7 * DAY;
  }
}
