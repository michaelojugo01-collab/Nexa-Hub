import type { LedgerAccountKey, LedgerPostingKind } from '@nexa/api-contract';

/**
 * A small double-entry journal for the mock (F12 Part C ledger explorer). It is a PROJECTION
 * of the earnings mock: the earnings server keeps entries and payouts (as before), and
 * `syncLedger` turns every change of state into balanced postings here. Postings are never
 * edited or removed; each one has an idempotency key and posting the same key twice does
 * nothing. The real backend's ledger (F7) is its own, heavily reviewed module: this only lets
 * the panel and its tests show how balances are explained from entries.
 */

export type LedgerAccountDef = {
  key: LedgerAccountKey;
  name: string;
  description: string;
  normalSide: 'debit' | 'credit';
  perSeller: boolean;
  inUse: boolean;
};

/** Spec F7 accounts, in the order the explorer shows them. */
export const LEDGER_ACCOUNTS: LedgerAccountDef[] = [
  {
    key: 'payments_clearing',
    name: 'Payments clearing',
    description: 'Money buyers paid, held with the payment provider until it is paid out.',
    normalSide: 'debit',
    perSeller: false,
    inUse: true,
  },
  {
    key: 'seller_pending',
    name: 'Seller pending',
    description: 'Sellers’ earnings still in the hold period.',
    normalSide: 'credit',
    perSeller: true,
    inUse: true,
  },
  {
    key: 'seller_available',
    name: 'Seller available',
    description: 'Sellers’ earnings ready for the next payout.',
    normalSide: 'credit',
    perSeller: true,
    inUse: true,
  },
  {
    key: 'escrow_hold',
    name: 'Escrow hold',
    description: 'Earnings held while a buyer’s bank disputes the payment (chargeback).',
    normalSide: 'credit',
    perSeller: true,
    inUse: true,
  },
  {
    key: 'platform_revenue',
    name: 'Platform revenue',
    description: 'Nexa’s fee on each sale (less fees returned with refunds).',
    normalSide: 'credit',
    perSeller: false,
    inUse: true,
  },
  {
    key: 'payouts_clearing',
    name: 'Payouts clearing',
    description: 'Payouts created and on their way to sellers’ banks.',
    normalSide: 'credit',
    perSeller: true,
    inUse: true,
  },
  {
    key: 'marketing_budget',
    name: 'Marketing budget',
    description: 'Money Nexa spends on sellers (goodwill credits, campaigns).',
    normalSide: 'debit',
    perSeller: false,
    inUse: true,
  },
  {
    key: 'processor_fees',
    name: 'Processor fees',
    description: 'The payment provider’s charges (not posted by the mock yet).',
    normalSide: 'debit',
    perSeller: false,
    inUse: false,
  },
  {
    key: 'refunds',
    name: 'Refunds',
    description: 'Refunds in flight with the provider (the mock refunds straight from clearing).',
    normalSide: 'debit',
    perSeller: false,
    inUse: false,
  },
  {
    key: 'referral_payable',
    name: 'Referral payable',
    description:
      'Referral commissions owed (R8): pending until the sale completes, held while a referral is reviewed.',
    normalSide: 'credit',
    perSeller: true,
    inUse: true,
  },
  {
    key: 'campaign_escrow',
    name: 'Campaign escrow',
    description: 'Campaign budgets paid up front, kept for clippers until each campaign settles.',
    normalSide: 'credit',
    perSeller: true,
    inUse: true,
  },
  {
    key: 'event_proceeds',
    name: 'Event proceeds',
    description: 'Ticket money kept for organisers until their event is over and settled (R15).',
    normalSide: 'credit',
    perSeller: true,
    inUse: true,
  },
  {
    key: 'event_reserve',
    name: 'Event reserve',
    description:
      'Nexa’s own money, set aside so buyers are refunded in full when an event that was paid early is cancelled (R15).',
    normalSide: 'credit',
    perSeller: false,
    inUse: true,
  },
];

export const accountDef = (key: LedgerAccountKey) => LEDGER_ACCOUNTS.find((a) => a.key === key)!;

export type LedgerLineRecord = {
  account: LedgerAccountKey;
  sellerId: string | null;
  debit: number;
  credit: number;
};

export type LedgerPostingRecord = {
  id: string;
  seq: number;
  at: number;
  kind: LedgerPostingKind;
  description: string;
  key: string;
  lines: LedgerLineRecord[];
  refs: {
    orderId: string | null;
    payoutId: string | null;
    adjustmentId: string | null;
    earningsEntryId: string | null;
  };
};

/** Where an earnings entry's money sits now. `in_payout`: moved with its payout. */
export type Bucket = 'pending' | 'available' | 'held' | 'in_payout';

export const BUCKET_ACCOUNT: Record<Exclude<Bucket, 'in_payout'>, LedgerAccountKey> = {
  pending: 'seller_pending',
  available: 'seller_available',
  held: 'escrow_hold',
};

export class UnbalancedPostingError extends Error {}

export class Journal {
  readonly postings: LedgerPostingRecord[] = [];
  private readonly keys = new Set<string>();
  private seq = 0;
  /** Bucket per earnings entry, and state per payout, as already posted. */
  readonly entryState = new Map<string, Bucket>();
  readonly payoutState = new Map<string, 'open' | 'paid'>();

  has(key: string) {
    return this.keys.has(key);
  }

  /**
   * Post once. Lines with zero amounts are dropped; debits must equal credits and every amount
   * must be a non-negative whole number of kobo, or nothing is posted (it throws).
   */
  post(p: Omit<LedgerPostingRecord, 'id' | 'seq'>): LedgerPostingRecord | null {
    if (this.keys.has(p.key)) return null;
    const lines = p.lines.filter((l) => l.debit !== 0 || l.credit !== 0);
    let debits = 0;
    let credits = 0;
    for (const l of lines) {
      if (
        !Number.isInteger(l.debit) ||
        !Number.isInteger(l.credit) ||
        l.debit < 0 ||
        l.credit < 0
      ) {
        throw new UnbalancedPostingError(`Bad amount in ${p.key}`);
      }
      debits += l.debit;
      credits += l.credit;
    }
    if (debits !== credits) throw new UnbalancedPostingError(`Unbalanced posting ${p.key}`);
    if (lines.length < 2) return null; // nothing moved (a zero amount)
    const record: LedgerPostingRecord = {
      ...p,
      lines,
      id: `lp_${p.key.replace(/[^a-z0-9]+/gi, '_')}`,
      seq: this.seq++,
    };
    this.keys.add(p.key);
    this.postings.push(record);
    return record;
  }

  /** Balance on the account's normal side (positive = the usual direction). */
  balance(account: LedgerAccountKey, sellerId?: string | null, until?: number) {
    const def = accountDef(account);
    let total = 0;
    for (const p of this.postings) {
      if (until !== undefined && p.at > until) continue;
      for (const l of p.lines) {
        if (l.account !== account) continue;
        if (sellerId !== undefined && sellerId !== null && l.sellerId !== sellerId) continue;
        total += def.normalSide === 'debit' ? l.debit - l.credit : l.credit - l.debit;
      }
    }
    return total;
  }

  totals() {
    let debits = 0;
    let credits = 0;
    let balanced = true;
    for (const p of this.postings) {
      let d = 0;
      let c = 0;
      for (const l of p.lines) {
        d += l.debit;
        c += l.credit;
      }
      if (d !== c) balanced = false;
      debits += d;
      credits += c;
    }
    return { debits, credits, balanced: balanced && debits === credits };
  }

  /** Oldest first, by time then by posting order. */
  sorted() {
    return [...this.postings].sort((a, b) => a.at - b.at || a.seq - b.seq);
  }
}

/** A line moving `amount` (kobo, may be negative) out of one account into another. */
export function transfer(
  from: { account: LedgerAccountKey; sellerId: string | null },
  to: { account: LedgerAccountKey; sellerId: string | null },
  amount: number,
): LedgerLineRecord[] {
  // Money leaving a credit-normal account is a debit there; a negative amount flips the sides.
  const a = Math.abs(amount);
  const [dr, cr] = amount >= 0 ? [from, to] : [to, from];
  return [
    { account: dr.account, sellerId: dr.sellerId, debit: a, credit: 0 },
    { account: cr.account, sellerId: cr.sellerId, debit: 0, credit: a },
  ];
}
