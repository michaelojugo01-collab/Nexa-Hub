import type {
  InvoiceFailureCode,
  InvoiceKind,
  InvoiceStatus,
  PaymentMethod,
  SubscriptionStatus,
  RequirementQuestion,
  ServiceFormat,
} from '@nexa/api-contract';

import type { ServicePackageRecord } from '../services/listing';

import type { SavedCardOutcome } from '../orders/server';
import { addMonths, CARD_RETRY_DAYS, DAY_MS, GRACE_DAYS } from './rules';

export type TierRecord = {
  id: string;
  storeSlug: string;
  name: string;
  priceKobo: number;
  description: string;
  benefits: string[];
  position: number;
  state: 'live' | 'archived';
  version: number;
  createdAt: number;
};

export type HistoryEvent = {
  at: number;
  what: string;
  actor: 'fan' | 'creator' | 'system' | 'admin';
};

export type RetainerService = {
  productId: string;
  productSlug: string;
  title: string;
  coverUrl: string | null;
  /** The package, format and questions: every month is made from this. */
  offer: { pkg: ServicePackageRecord; format: ServiceFormat; questions: RequirementQuestion[] };
};

export type SubRecord = {
  id: string;
  userId: string;
  /** First name or username when they joined: never a phone or an email. */
  fanName: string;
  storeSlug: string;
  tierId: string;
  tierName: string;
  /** R9 retainers: the service and the package as it was when they joined. */
  service?: RetainerService | null;
  /** What this member pays each month (R3-3: kept when the tier's price changes). */
  priceKobo: number;
  status: SubscriptionStatus;
  method: PaymentMethod | null;
  cardLast4: string | null;
  periodStart: number | null;
  periodEnd: number | null;
  /** Drip counts from here (the latest start). */
  startedAt: number | null;
  reactivatedAt: number | null;
  cancelledAt: number | null;
  graceEndsAt: number | null;
  /** When access ended (lapsed or ended). */
  endedAt: number | null;
  /** R3-4: a downgrade waiting for the next renewal. */
  pendingChange: { tierId: string; tierName: string; priceKobo: number } | null;
  /** R3-4: an upgrade waiting for its charge to be paid. */
  pendingUpgrade: { invoiceId: string; tierId: string; tierName: string; priceKobo: number } | null;
  openInvoiceId: string | null;
  /** Mock only: how the next saved-card charge ends (Dev settings). */
  nextOutcome: SavedCardOutcome;
  /** Mock only: when a "slow bank" charge started. */
  renewingSince: number | null;
  /** Access spans [from, to|null] for analytics (members, churn). */
  spans: [number, number | null][];
  /** Notifications already sent (once each). */
  sent: Record<string, true>;
  history: HistoryEvent[];
  version: number;
};

export type InvoiceRecord = {
  id: string;
  subscriptionId: string;
  kind: InvoiceKind;
  status: InvoiceStatus;
  amountKobo: number;
  periodStart: number;
  periodEnd: number;
  /** Null for invoices paid before this mock existed (fixtures) and until an order is made. */
  orderId: string | null;
  createdAt: number;
  paidAt: number | null;
  failure: { code: InvoiceFailureCode; message: string } | null;
  nextRetryAt: number | null;
  attempts: number;
  /** Card retries already tried. */
  retriesDone: number;
  /** The tier the invoice is for (first month and upgrades). */
  tierId: string;
  tierName: string;
};

export type MembershipsDb = {
  tiers: Record<string, TierRecord>;
  subs: Record<string, SubRecord>;
  invoices: Record<string, InvoiceRecord>;
  settings: Record<string, { showSubscriberCount: boolean }>;
  /** `${userId}:${key}` → subscription id (POST subscribe and change-tier). */
  keys: Record<string, { subscriptionId: string; orderId: string | null; fingerprint: string }>;
  seq: number;
};

const tier = (
  id: string,
  storeSlug: string,
  position: number,
  name: string,
  priceKobo: number,
  description: string,
  benefits: string[],
  createdAt: number,
): TierRecord => ({
  id,
  storeSlug,
  name,
  priceKobo,
  description,
  benefits,
  position,
  state: 'live',
  version: 1,
  createdAt,
});

type FixtureSub = {
  id: string;
  userId: string;
  fanName: string;
  storeSlug: string;
  tierId: string;
  status: SubscriptionStatus;
  method: PaymentMethod;
  /** Days from now to the end of the current (or last) period. */
  periodEndDays: number;
  /** Months paid before the current period. */
  monthsBefore: number;
  priceKobo?: number;
  nextOutcome?: SavedCardOutcome;
};

/**
 * Fixtures, dated from now. Adaeze runs three tiers with members in every state (Chidi past
 * due, Ngozi lapsed, Tunde cancelled but still in), so every screen has something to show.
 */
export function membershipFixtures(now: number): MembershipsDb {
  const tiers: Record<string, TierRecord> = {};
  const add = (t: TierRecord) => (tiers[t.id] = t);
  const created = now - 120 * DAY_MS;
  add(
    tier(
      'tier_fx_ad_1',
      'adaezeprints',
      1,
      'Supporter',
      50_000,
      'Keep the patterns coming.',
      ['A thank-you post every month', 'Early look at new patterns'],
      created,
    ),
  );
  add(
    tier(
      'tier_fx_ad_2',
      'adaezeprints',
      2,
      'Standard',
      150_000,
      'Members-only pattern files and the stories behind them.',
      [
        'Everything in Supporter',
        'A members-only pattern file each month',
        'Behind-the-scenes posts',
      ],
      created,
    ),
  );
  add(
    tier(
      'tier_fx_ad_3',
      'adaezeprints',
      3,
      'VIP',
      500_000,
      'For the people who want it all.',
      ['Everything in Standard', 'Monthly live Q&A replay', 'A custom colourway each quarter'],
      created,
    ),
  );
  add(
    tier(
      'tier_fx_ss_1',
      'studysmartabuja',
      1,
      'Study group',
      100_000,
      'Weekly past-question walkthroughs for members.',
      ['A weekly walkthrough post', 'Members-only revision notes'],
      created,
    ),
  );

  const db: MembershipsDb = {
    tiers,
    subs: {},
    invoices: {},
    settings: {
      adaezeprints: { showSubscriberCount: true },
      studysmartabuja: { showSubscriberCount: true },
    },
    keys: {},
    seq: 1,
  };

  const subs: FixtureSub[] = [
    // Chidi: Standard with Adaeze, card renewal failed yesterday (bank's one-time code), in grace.
    {
      id: 'sub_fx_chidi_ad',
      userId: 'usr_chidi',
      fanName: 'Chidi',
      storeSlug: 'adaezeprints',
      tierId: 'tier_fx_ad_2',
      status: 'past_due',
      method: 'card',
      periodEndDays: -1.2,
      monthsBefore: 2,
      nextOutcome: 'declined',
    },
    // Chidi: Study group with Tunde, pays by bank transfer, renews in 9 days.
    {
      id: 'sub_fx_chidi_ss',
      userId: 'usr_chidi',
      fanName: 'Chidi',
      storeSlug: 'studysmartabuja',
      tierId: 'tier_fx_ss_1',
      status: 'active',
      method: 'bank_transfer',
      periodEndDays: 9,
      monthsBefore: 1,
    },
    // Ngozi: Supporter with Adaeze, lapsed 6 days ago.
    {
      id: 'sub_fx_ngozi_ad',
      userId: 'usr_ngozi',
      fanName: 'Ngozi',
      storeSlug: 'adaezeprints',
      tierId: 'tier_fx_ad_1',
      status: 'lapsed',
      method: 'card',
      periodEndDays: -(GRACE_DAYS + 6),
      monthsBefore: 1,
    },
    // Tunde: VIP with Adaeze, cancelled, still has access for 12 days.
    {
      id: 'sub_fx_tunde_ad',
      userId: 'usr_tunde',
      fanName: 'Tunde',
      storeSlug: 'adaezeprints',
      tierId: 'tier_fx_ad_3',
      status: 'cancelled_active',
      method: 'card',
      periodEndDays: 12,
      monthsBefore: 0,
    },
  ];
  const fans: [string, string, number, SubscriptionStatus, PaymentMethod, number, number?][] = [
    ['Tolu', 'tier_fx_ad_2', 3, 'active', 'card', 2],
    ['Bisi', 'tier_fx_ad_2', 6, 'active', 'card', 3],
    ['Emeka', 'tier_fx_ad_1', 9, 'active', 'ussd', 1],
    ['Kemi', 'tier_fx_ad_3', 14, 'active', 'card', 4],
    ['Ife', 'tier_fx_ad_2', 17, 'active', 'card', 1, 120_000],
    ['Seyi', 'tier_fx_ad_2', 21, 'active', 'bank_transfer', 2],
    ['Uche', 'tier_fx_ad_1', 25, 'active', 'card', 0],
    ['Zainab', 'tier_fx_ad_2', 1.5, 'active', 'card', 2],
    ['Musa', 'tier_fx_ad_1', -2, 'past_due', 'bank_transfer', 1],
    ['Halima', 'tier_fx_ad_2', -20, 'ended', 'card', 1],
    ['Femi', 'tier_fx_ad_2', 28, 'active', 'card', 0],
  ];
  fans.forEach(([name, tierId, days, status, method, before, price], i) => {
    subs.push({
      id: `sub_fx_fan_${String(i + 1).padStart(2, '0')}`,
      userId: `usr_fan_${String(i + 1).padStart(2, '0')}`,
      fanName: name,
      storeSlug: 'adaezeprints',
      tierId,
      status,
      method,
      periodEndDays: days,
      monthsBefore: before,
      priceKobo: price,
    });
  });

  let inv = 0;
  const invoice = (
    s: SubRecord,
    kind: InvoiceKind,
    status: InvoiceStatus,
    periodStart: number,
    periodEnd: number,
    paidAt: number | null,
  ): InvoiceRecord => {
    const record: InvoiceRecord = {
      id: `inv_fx_${(++inv).toString().padStart(3, '0')}`,
      subscriptionId: s.id,
      kind,
      status,
      amountKobo: s.priceKobo,
      periodStart,
      periodEnd,
      orderId: null,
      createdAt: periodStart,
      paidAt,
      failure: null,
      nextRetryAt: null,
      attempts: paidAt ? 1 : 0,
      retriesDone: 0,
      tierId: s.tierId,
      tierName: s.tierName,
    };
    db.invoices[record.id] = record;
    return record;
  };

  for (const f of subs) {
    const t = tiers[f.tierId]!;
    const periodEnd = now + f.periodEndDays * DAY_MS;
    const periodStart = addMonths(periodEnd, -1);
    const firstStart = addMonths(periodStart, -f.monthsBefore);
    const s: SubRecord = {
      id: f.id,
      userId: f.userId,
      fanName: f.fanName,
      storeSlug: f.storeSlug,
      tierId: t.id,
      tierName: t.name,
      priceKobo: f.priceKobo ?? t.priceKobo,
      status: f.status,
      method: f.method,
      cardLast4: f.method === 'card' ? '4242' : null,
      periodStart,
      periodEnd,
      startedAt: firstStart,
      reactivatedAt: null,
      cancelledAt: f.status === 'cancelled_active' ? now - 3 * DAY_MS : null,
      graceEndsAt: null,
      endedAt: null,
      pendingChange: null,
      pendingUpgrade: null,
      openInvoiceId: null,
      nextOutcome: f.nextOutcome ?? 'success',
      renewingSince: null,
      spans: [[firstStart, null]],
      sent: {},
      history: [{ at: firstStart, what: `Joined ${t.name}`, actor: 'fan' }],
      version: 1,
    };
    db.subs[s.id] = s;
    // Paid months, oldest first.
    for (let m = f.monthsBefore; m >= 0; m--) {
      const start = addMonths(periodStart, -m);
      invoice(
        s,
        m === f.monthsBefore ? 'first' : 'renewal',
        'paid',
        start,
        addMonths(start, 1),
        start,
      );
    }
    if (f.status === 'past_due' || f.status === 'lapsed') {
      const due = invoice(s, 'renewal', 'pending', periodEnd, addMonths(periodEnd, 1), null);
      s.graceEndsAt = periodEnd + GRACE_DAYS * DAY_MS;
      s.sent[`${s.id}:${periodEnd}:upcoming`] = true;
      s.sent[`${s.id}:${periodEnd}:due`] = true;
      if (f.method === 'card') {
        due.status = 'retrying';
        due.failure = {
          code: 'three_ds_failed',
          message: 'Your bank asked for a one-time code and it wasn’t completed.',
        };
        due.attempts = 1;
        // The day-1 retry already happened if we are past it.
        const retries = CARD_RETRY_DAYS.filter((d) => periodEnd + d * DAY_MS <= now).length;
        due.attempts += retries;
        due.retriesDone = retries;
        const next = CARD_RETRY_DAYS[retries];
        due.nextRetryAt = next === undefined ? null : periodEnd + next * DAY_MS;
        if (next === undefined) due.status = 'failed';
        s.history.push({ at: periodEnd, what: 'Renewal charge failed', actor: 'system' });
      } else {
        s.history.push({ at: periodEnd, what: 'Renewal due (bank transfer)', actor: 'system' });
      }
      s.openInvoiceId = due.id;
      if (f.status === 'lapsed') {
        due.status = f.method === 'card' ? 'failed' : 'void';
        due.nextRetryAt = null;
        s.openInvoiceId = null;
        s.endedAt = s.graceEndsAt;
        s.spans = [[firstStart, s.graceEndsAt]];
        s.history.push({
          at: s.graceEndsAt,
          what: 'Grace ended unpaid: access ended',
          actor: 'system',
        });
      }
    }
    if (f.status === 'cancelled_active') {
      s.history.push({
        at: s.cancelledAt!,
        what: 'Cancelled (access to the end of the period)',
        actor: 'fan',
      });
    }
    if (f.status === 'ended') {
      s.cancelledAt = periodEnd - 10 * DAY_MS;
      s.endedAt = periodEnd;
      s.spans = [[firstStart, periodEnd]];
      s.history.push({
        at: s.cancelledAt,
        what: 'Cancelled (access to the end of the period)',
        actor: 'fan',
      });
      s.history.push({ at: periodEnd, what: 'Membership ended', actor: 'system' });
    }
  }
  return db;
}
