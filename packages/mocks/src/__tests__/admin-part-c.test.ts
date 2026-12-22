import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ApiError,
  createAdminClient,
  createApiClient,
  type AdminClient,
  type AdminRole,
  type ApiClient,
} from '@nexa/api-contract';

import { createMockBackend, type MockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

/**
 * F12 Part C mock: payouts queue, ledger explorer (read only), two-person adjustments,
 * featured slots, platform metrics and admin accounts. Every rule here is the server's; the
 * panel only shows what it returns.
 */
const EMAIL: Record<AdminRole | 'finance2', string> = {
  support: 'bisi@nexahub.ng',
  moderator: 'kemi@nexahub.ng',
  finance: 'femi@nexahub.ng',
  finance2: 'ifeoma@nexahub.ng',
  super_admin: 'ola@nexahub.ng',
};
const ROLES: AdminRole[] = ['support', 'moderator', 'finance', 'super_admin'];
const REASON = 'Checked the payout history and the seller’s bank details.';
const ADAEZE = 'usr_adaeze';

function setup() {
  const backend = createMockBackend();
  const fetch = backend.fetch({ delayMs: 0 });
  async function as(who: keyof typeof EMAIL | string): Promise<AdminClient> {
    let token: string | null = null;
    const client = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const email = who in EMAIL ? EMAIL[who as keyof typeof EMAIL] : who;
    const { twoStepToken } = await client.signIn({ email, password: 'nexa-admin' });
    token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
    return client;
  }
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  async function user(phone: string): Promise<ApiClient> {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  }
  return { backend, as, user, anon };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

/** The four identities that tie the journal to a seller's Earnings summary, to the kobo. */
async function expectLedgerMatchesEarnings(backend: MockBackend, seller: ApiClient, id: string) {
  const s = await seller.getEarningsSummary();
  const j = await backend.earnings.ledger();
  expect(j.totals().balanced).toBe(true);
  expect(j.balance('seller_pending', id)).toBe(s.pending.amountKobo);
  expect(j.balance('seller_available', id) + j.balance('payouts_clearing', id)).toBe(
    s.available.amountKobo,
  );
  expect(j.balance('escrow_hold', id)).toBe(s.onHold?.amountKobo ?? 0);
  const paid = j.postings
    .filter((p) => p.kind === 'payout_paid')
    .flatMap((p) => p.lines)
    .filter((l) => l.account === 'payouts_clearing' && l.sellerId === id)
    .reduce((t, l) => t + l.debit, 0);
  expect(paid).toBe(s.paidToDate.amountKobo);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Part C permission matrix (server enforced)', () => {
  const CASES: { name: string; allowed: AdminRole[]; run: (c: AdminClient) => Promise<unknown> }[] =
    [
      {
        name: 'see payouts',
        allowed: ['support', 'finance', 'super_admin'],
        run: (c) => c.listPayouts(),
      },
      {
        name: 'see the ledger',
        allowed: ['finance', 'super_admin'],
        run: (c) => c.ledgerAccounts({}),
      },
      {
        name: 'see ledger entries',
        allowed: ['finance', 'super_admin'],
        run: (c) => c.ledgerEntries(),
      },
      {
        name: 'see adjustments',
        allowed: ['finance', 'super_admin'],
        run: (c) => c.listAdjustments(),
      },
      { name: 'see featured', allowed: ['moderator', 'super_admin'], run: (c) => c.listFeatured() },
      {
        name: 'see metrics',
        allowed: ['support', 'moderator', 'finance', 'super_admin'],
        run: (c) => c.metrics({ range: '7d' }),
      },
      { name: 'manage admins', allowed: ['super_admin'], run: (c) => c.listAdminAccounts() },
    ];
  for (const k of CASES) {
    it(`only ${k.allowed.join(', ')} can ${k.name}`, async () => {
      const { as } = setup();
      for (const role of ROLES) {
        const result = await code(k.run(await as(role)));
        expect([role, result]).toEqual([role, k.allowed.includes(role) ? 'OK' : 'FORBIDDEN_ROLE']);
      }
    });
  }

  it('support sees payouts but cannot act on them', async () => {
    const { as } = setup();
    const support = await as('support');
    const scheduled = (await support.listPayouts({ status: 'scheduled' })).data[0]!;
    const detail = await support.getPayout(scheduled.id);
    expect(Object.values(detail.can).every((v) => v === false)).toBe(true);
    expect(
      await code(
        support.payoutAction(scheduled.id, 'pause', {
          reason: REASON,
          expectedVersion: scheduled.version,
        }),
      ),
    ).toBe('FORBIDDEN_ROLE');
  });
});

describe('payouts queue', () => {
  it('lists the queue with filters, the attention view and amounts in kobo', async () => {
    const { as } = setup();
    const finance = await as('finance');
    const all = await finance.listPayouts({ limit: 100 });
    expect(all.total).toBeGreaterThanOrEqual(8);
    for (const p of all.data) expect(Number.isInteger(p.amount.amountKobo)).toBe(true);
    const attention = await finance.listPayouts({ view: 'attention', limit: 100 });
    expect(attention.data.length).toBeGreaterThan(0);
    for (const p of attention.data) expect(['failed', 'retrying', 'frozen']).toContain(p.status);
    const big = await finance.listPayouts({ minKobo: 100_000_000, limit: 100 });
    for (const p of big.data) expect(p.amount.amountKobo).toBeGreaterThanOrEqual(100_000_000);
    const byAmount = await finance.listPayouts({ sort: 'amount_desc', limit: 100 });
    const amounts = byAmount.data.map((p) => p.amount.amountKobo);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    for (const p of all.data) expect(p.account.accountNumberMasked).toMatch(/^•+ ?\d{4}$/);
  });

  it('pause → the seller sees the message → resume; every action audited', async () => {
    const { as, backend } = setup();
    const finance = await as('finance');
    const p = (await finance.listPayouts({ status: 'scheduled', limit: 100 })).data[0]!;
    expect(
      await code(
        finance.payoutAction(p.id, 'pause', { reason: 'short', expectedVersion: p.version }),
      ),
    ).toBe('REASON_REQUIRED');
    const paused = await finance.payoutAction(p.id, 'pause', {
      reason: REASON,
      expectedVersion: p.version,
    });
    expect(paused.paused).toBe(true);
    expect(paused.notice).toBeTruthy();
    expect(paused.can.resume).toBe(true);
    expect((await finance.listPayouts({ view: 'paused' })).data.map((x) => x.id)).toContain(p.id);
    // A stale version is refused.
    expect(
      await code(
        finance.payoutAction(p.id, 'resume', { reason: REASON, expectedVersion: p.version }),
      ),
    ).toBe('STALE_VERSION');
    // Time passes: a paused payout is not sent.
    await backend.earnings.advanceDays(10);
    expect((await finance.getPayout(p.id)).status).toBe('scheduled');
    const resumed = await finance.payoutAction(p.id, 'resume', {
      reason: REASON,
      expectedVersion: paused.version,
    });
    expect(resumed.paused).toBe(false);
    expect(resumed.history.map((h) => h.action)).toEqual(
      expect.arrayContaining(['paused', 'resumed']),
    );
    const log = await (await as('super_admin')).listAuditLog({ targetType: 'payout' } as never);
    expect(log.data.map((e) => e.action)).toEqual(
      expect.arrayContaining(['payouts.pause', 'payouts.resume']),
    );
  });

  it('freeze from the panel shows the seller a message; only an admin freeze can be unfrozen', async () => {
    const { as, user, backend } = setup();
    const finance = await as('finance');
    const adaeze = await user('+2348031234567');
    await backend.earnings.advanceDays(8);
    await backend.earnings.runPayout(ADAEZE, 'failed_then_paid');
    const before = await adaeze.getEarningsSummary();
    const open = (await finance.listPayouts({ sellerId: ADAEZE, limit: 100 })).data.find(
      (p) => p.status === 'failed',
    );
    expect(open).toBeDefined();
    {
      if (!open) return;
      const frozen = await finance.payoutAction(open.id, 'freeze', {
        reason: REASON,
        expectedVersion: open.version,
      });
      expect(frozen.status).toBe('frozen');
      expect(frozen.frozenBy).toBe('admin');
      const seller = await adaeze.getPayout(open.id);
      expect(seller.notice).toBeTruthy();
      const back = await finance.payoutAction(open.id, 'unfreeze', {
        reason: REASON,
        expectedVersion: frozen.version,
      });
      expect(back.status).toBe('failed');
      expect(back.history.map((h) => h.action)).toEqual(
        expect.arrayContaining(['frozen', 'unfrozen']),
      );
      expect((await adaeze.getEarningsSummary()).available).toEqual(before.available);
    }
    const systemFrozen = (await finance.listPayouts({ status: 'frozen', limit: 100 })).data.find(
      (p) => p.frozenBy === 'system',
    )!;
    expect(
      await code(
        finance.payoutAction(systemFrozen.id, 'unfreeze', {
          reason: REASON,
          expectedVersion: systemFrozen.version,
        }),
      ),
    ).toBe('INVALID_STATE');
  });

  it('retry pays a failed payout, but not while payouts are switched off', async () => {
    const { as, backend } = setup();
    const finance = await as('finance');
    const failed = (await finance.listPayouts({ view: 'attention', limit: 100 })).data.find(
      (p) => p.status === 'failed' || p.status === 'retrying',
    )!;
    await backend.earnings.setPayoutsDisabled(true);
    expect(
      await code(
        finance.payoutAction(failed.id, 'retry', {
          reason: REASON,
          expectedVersion: failed.version,
        }),
      ),
    ).toBe('PAYOUTS_DISABLED');
    await backend.earnings.setPayoutsDisabled(false);
    const now = await finance.getPayout(failed.id);
    const paid = await finance.payoutAction(failed.id, 'retry', {
      reason: REASON,
      expectedVersion: now.version,
    });
    expect(paid.status).toBe('paid');
    expect(paid.attempts).toBe(now.attempts + 1);
    // Paid payouts take no actions.
    expect(Object.values(paid.can).every((v) => v === false)).toBe(true);
  });
});

describe('ledger', () => {
  it('always balances and equals every seller’s Earnings to the kobo', async () => {
    const { backend, user } = setup();
    const adaeze = await user('+2348031234567');
    await expectLedgerMatchesEarnings(backend, adaeze, ADAEZE);
    await backend.earnings.advanceDays(4);
    await expectLedgerMatchesEarnings(backend, adaeze, ADAEZE);
  });

  it('a seeded random walk of sales, refunds, payouts, holds and adjustments keeps every identity', async () => {
    const { backend, user, as } = setup();
    const adaeze = await user('+2348031234567');
    const finance = await as('finance');
    const ifeoma = await as('finance2');
    let s = 42;
    const random = () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
    const sales: string[] = [];
    for (let step = 0; step < 50; step++) {
      const r = random();
      if (r < 0.3) {
        sales.push(
          await backend.earnings.addTestSale(ADAEZE, 10_000 + Math.floor(random() * 2_000_000)),
        );
      } else if (r < 0.4 && sales.length) {
        await backend.earnings.addTestRefund(sales[Math.floor(random() * sales.length)]!);
      } else if (r < 0.55) {
        await backend.earnings.runPayout(
          ADAEZE,
          (['paid', 'failed_then_paid', 'failed_twice_frozen'] as const)[Math.floor(random() * 3)]!,
        );
      } else if (r < 0.7) {
        const credit = random() < 0.6;
        const amountKobo = 1_000 + Math.floor(random() * 50_000);
        const proposed = await finance.proposeAdjustment({
          debit: credit
            ? { account: 'marketing_budget', sellerId: null }
            : { account: 'seller_available', sellerId: ADAEZE },
          credit: credit
            ? { account: 'seller_available', sellerId: ADAEZE }
            : { account: 'platform_revenue', sellerId: null },
          amountKobo,
          sellerNote: 'Goodwill credit for a slow payout',
          reason: REASON,
          idempotencyKey: `walk-${step}-key`,
        });
        await code(
          ifeoma.decideAdjustment(proposed.id, 'approve', {
            reason: REASON,
            expectedVersion: proposed.version,
          }),
        );
      } else {
        await backend.earnings.advanceDays(1);
      }
      await expectLedgerMatchesEarnings(backend, adaeze, ADAEZE);
    }
  });

  it('postings are idempotent: syncing again never adds or changes one', async () => {
    const { backend } = setup();
    const j = await backend.earnings.ledger();
    const before = j.postings.map((p) => p.id);
    await backend.earnings.ledger();
    await backend.earnings.ledger();
    expect((await backend.earnings.ledger()).postings.map((p) => p.id)).toEqual(before);
    expect(new Set(before).size).toBe(before.length);
  });

  it('the explorer filters by account, seller and kind, with a running balance for one account', async () => {
    const { as } = setup();
    const finance = await as('finance');
    const accounts = await finance.ledgerAccounts({});
    expect(accounts.totals.balanced).toBe(true);
    expect(accounts.totals.debits).toEqual(accounts.totals.credits);
    const perSeller = await finance.ledgerAccounts({ sellerId: ADAEZE });
    expect(perSeller.data.every((a) => a.perSeller)).toBe(true);
    const available = perSeller.data.find((a) => a.key === 'seller_available')!;
    const entries = await finance.ledgerEntries({
      account: 'seller_available',
      sellerId: ADAEZE,
      limit: 100,
    });
    expect(entries.data.length).toBeGreaterThan(0);
    expect(entries.data[0]!.balanceAfter).toEqual(available.balance);
    for (const p of entries.data) {
      const d = p.lines.reduce((t, l) => t + (l.debit?.amountKobo ?? 0), 0);
      const c = p.lines.reduce((t, l) => t + (l.credit?.amountKobo ?? 0), 0);
      expect(d).toBe(c);
      expect(p.idempotencyKey).toBeTruthy();
    }
    const sales = await finance.ledgerEntries({ kind: 'sale', limit: 100 });
    expect(sales.data.every((p) => p.kind === 'sale')).toBe(true);
    const one = await finance.ledgerEntry(sales.data[0]!.id);
    expect(one.id).toBe(sales.data[0]!.id);
    expect(await code(finance.ledgerEntries({ account: 'wallet' as never }))).toBe(
      'VALIDATION_ERROR',
    );
  });
});

describe('adjustments (two-person)', () => {
  const credit = (amountKobo: number, key: string) => ({
    debit: { account: 'marketing_budget' as const, sellerId: null },
    credit: { account: 'seller_available' as const, sellerId: ADAEZE },
    amountKobo,
    sellerNote: 'Goodwill credit for a late payout',
    reason: REASON,
    idempotencyKey: key,
  });

  it('the proposer can’t approve; a second finance admin can, once; the seller sees an Adjustment line', async () => {
    const { as, user, backend } = setup();
    const femi = await as('finance');
    const ifeoma = await as('finance2');
    const adaeze = await user('+2348031234567');
    const before = await adaeze.getEarningsSummary();
    const a = await femi.proposeAdjustment(credit(250_000, 'adj-test-0001'));
    expect(a.status).toBe('pending');
    expect(a.can.approve).toBe(false);
    // Same key → same proposal.
    expect((await femi.proposeAdjustment(credit(250_000, 'adj-test-0001'))).id).toBe(a.id);
    expect(
      await code(
        femi.decideAdjustment(a.id, 'approve', { reason: REASON, expectedVersion: a.version }),
      ),
    ).toBe('SELF_APPROVAL_NOT_ALLOWED');
    expect((await ifeoma.getAdjustment(a.id)).can.approve).toBe(true);
    const approved = await ifeoma.decideAdjustment(a.id, 'approve', {
      reason: REASON,
      expectedVersion: a.version,
    });
    expect(approved.status).toBe('approved');
    expect(approved.postingId).toBeTruthy();
    expect(
      await code(
        (await as('super_admin')).decideAdjustment(a.id, 'approve', {
          reason: REASON,
          expectedVersion: approved.version,
        }),
      ),
    ).toBe('ALREADY_DECIDED');
    const after = await adaeze.getEarningsSummary();
    expect(after.available.amountKobo).toBe(before.available.amountKobo + 250_000);
    const tx = await adaeze.listEarningsTransactions({ limit: 50 } as never);
    expect(tx.data.some((t) => t.type === 'adjustment' && t.net.amountKobo === 250_000)).toBe(true);
    // Exactly one posting for this adjustment.
    const j = await backend.earnings.ledger();
    expect(j.postings.filter((p) => p.refs.adjustmentId === a.id)).toHaveLength(1);
    await expectLedgerMatchesEarnings(backend, adaeze, ADAEZE);
  });

  it('above ₦500,000 needs a super-admin approver', async () => {
    const { as } = setup();
    const femi = await as('finance');
    const a = await femi.proposeAdjustment(credit(50_000_001, 'adj-test-big1'));
    expect(a.needsSuperAdmin).toBe(true);
    const ifeoma = await as('finance2');
    expect((await ifeoma.getAdjustment(a.id)).can.approve).toBe(false);
    expect(
      await code(
        ifeoma.decideAdjustment(a.id, 'approve', { reason: REASON, expectedVersion: a.version }),
      ),
    ).toBe('FORBIDDEN_ROLE');
    const ok = await (
      await as('super_admin')
    ).decideAdjustment(a.id, 'approve', {
      reason: REASON,
      expectedVersion: a.version,
    });
    expect(ok.status).toBe('approved');
  });

  it('an adjustment is one posting, available at once, even when the clock ticks on every read', async () => {
    const { as, backend } = setup();
    const femi = await as('finance');
    const ifeoma = await as('finance2');
    const a = await femi.proposeAdjustment(credit(250_000, 'adj-test-tick'));
    let t = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => t++);
    await ifeoma.decideAdjustment(a.id, 'approve', {
      reason: REASON,
      expectedVersion: a.version,
    });
    const postings = await ifeoma.ledgerEntries({ adjustmentId: a.id });
    vi.restoreAllMocks();
    expect(postings.data.map((p) => p.kind)).toEqual(['adjustment']);
    expect((await backend.earnings.ledger()).totals().balanced).toBe(true);
  });

  it('refuses a debit that would take the seller below zero, and accounts that can’t be adjusted', async () => {
    const { as } = setup();
    const femi = await as('finance');
    const ifeoma = await as('finance2');
    const take = await femi.proposeAdjustment({
      debit: { account: 'seller_available', sellerId: ADAEZE },
      credit: { account: 'platform_revenue', sellerId: null },
      amountKobo: 900_000_000_00,
      sellerNote: 'Recovering a duplicate credit',
      reason: REASON,
      idempotencyKey: 'adj-test-debit',
    });
    expect(
      await code(
        (await as('super_admin')).decideAdjustment(take.id, 'approve', {
          reason: REASON,
          expectedVersion: take.version,
        }),
      ),
    ).toBe('INSUFFICIENT_BALANCE');
    expect((await ifeoma.getAdjustment(take.id)).status).toBe('pending');
    expect(
      await code(
        femi.proposeAdjustment({
          ...credit(1_000, 'adj-test-bad1'),
          debit: { account: 'seller_pending', sellerId: ADAEZE },
        }),
      ),
    ).toBe('ADJUSTMENT_NOT_ALLOWED');
    expect(
      await code(
        femi.proposeAdjustment({
          ...credit(1_000, 'adj-test-bad2'),
          debit: { account: 'seller_available', sellerId: 'usr_chidi' },
        }),
      ),
    ).toBe('ADJUSTMENT_NOT_ALLOWED');
    expect(await code(femi.proposeAdjustment({ ...credit(10.5, 'adj-test-bad3') }))).toBe(
      'VALIDATION_ERROR',
    );
  });

  it('a rejection posts nothing; proposals expire after 7 days', async () => {
    const { as, backend } = setup();
    const femi = await as('finance');
    const ifeoma = await as('finance2');
    const count = async () => (await backend.earnings.ledger()).postings.length;
    const a = await femi.proposeAdjustment(credit(5_000, 'adj-test-rej1'));
    const n = await count();
    const rejected = await ifeoma.decideAdjustment(a.id, 'reject', {
      reason: REASON,
      expectedVersion: a.version,
    });
    expect(rejected.status).toBe('rejected');
    expect(rejected.postingId).toBeNull();
    expect(await count()).toBe(n);

    vi.useFakeTimers({ toFake: ['Date'] });
    const b = await femi.proposeAdjustment(credit(5_000, 'adj-test-exp1'));
    vi.setSystemTime(Date.now() + 8 * 86_400_000);
    const ifeomaLater = await as('finance2');
    expect((await ifeomaLater.getAdjustment(b.id)).status).toBe('expired');
    expect(
      await code(
        ifeomaLater.decideAdjustment(b.id, 'approve', {
          reason: REASON,
          expectedVersion: b.version,
        }),
      ),
    ).toBe('INVALID_STATE');
  });
});

describe('featured slots', () => {
  it('seeds live slots from the featured fixtures and drives Home’s Featured section', async () => {
    const { as, backend } = setup();
    const kemi = await as('moderator');
    const page = await kemi.listFeatured({ placement: 'home_row' });
    expect(page.positions).toBe(6);
    expect(page.maxDays).toBe(30);
    const live = page.data.filter((s) => s.status === 'live');
    expect(live.length).toBeGreaterThan(0);
    const home = await backend.search.home(undefined, { homeFeatured: true });
    const section = (
      home.body as { sections: { type: string; items: { id: string }[] }[] }
    ).sections.find((x) => x.type === 'featured')!;
    expect(section.items.map((i) => i.id)).toEqual(live.map((s) => s.product.id));
  });

  it('enforces positions, 30 days, live products; removal is early and audited', async () => {
    const { as, backend } = setup();
    const kemi = await as('moderator');
    const page = await kemi.listFeatured({ placement: 'home_row' });
    const featured = new Set(page.data.map((s) => s.product.id));
    const candidate = (await backend.products.listedRecords()).find((p) => !featured.has(p.id))!;
    const start = new Date(Date.now() + 60_000).toISOString();
    const end = (days: number) => new Date(Date.now() + 60_000 + days * 86_400_000).toISOString();
    const free = [1, 2, 3, 4, 5, 6].find(
      (n) =>
        !page.data.some(
          (s) => s.position === n && (s.status === 'live' || s.status === 'scheduled'),
        ),
    )!;
    const taken = page.data.find((s) => s.status === 'live')!.position;
    const body = {
      position: free,
      productId: candidate.id,
      startsAt: start,
      endsAt: end(7),
      reason: REASON,
    };
    expect(await code(kemi.createFeatured({ ...body, endsAt: end(31) }))).toBe('VALIDATION_ERROR');
    expect(await code(kemi.createFeatured({ ...body, position: 7 }))).toBe('VALIDATION_ERROR');
    expect(await code(kemi.createFeatured({ ...body, position: taken }))).toBe('INVALID_STATE');
    expect(await code(kemi.createFeatured({ ...body, productId: 'prd_nope' }))).toBe(
      'VALIDATION_ERROR',
    );
    const slot = await kemi.createFeatured(body);
    expect(slot.status).toBe('scheduled');
    expect(await code(kemi.createFeatured({ ...body, position: free === 6 ? 5 : 6 }))).toBe(
      'INVALID_STATE',
    );
    const removed = await kemi.removeFeatured(slot.id, {
      reason: REASON,
      expectedVersion: slot.version,
    });
    expect(removed.status).toBe('removed');
    expect(removed.can.remove).toBe(false);
    const log = await (
      await as('super_admin')
    ).listAuditLog({ targetType: 'featured_slot' } as never);
    expect(log.data.map((e) => e.action)).toEqual(
      expect.arrayContaining(['featured.create', 'featured.remove']),
    );
  });

  it('a suspended seller’s product drops off Home automatically', async () => {
    const { as, backend } = setup();
    const ola = await as('super_admin');
    const live = (await ola.listFeatured({ placement: 'home_row' })).data.filter(
      (s) => s.status === 'live',
    );
    const records = await backend.products.allRecords();
    const stores = await backend.stores.allStoreRecords();
    const target = live[0]!;
    const slug = records.find((r) => r.id === target.product.id)!.storeSlug;
    const ownerId = stores.find((s) => s.slug === slug)!.ownerId;
    const u = await ola.getUser(ownerId);
    await ola.userAction(ownerId, 'suspend', {
      reason: REASON,
      expectedVersion: u.version,
    } as never);
    const after = (await ola.listFeatured({ placement: 'home_row' })).data.find(
      (s) => s.id === target.id,
    )!;
    expect(after.hiddenReason).toBeTruthy();
    expect(await backend.admin.partC.homeFeaturedIds()).not.toContain(target.product.id);
  });
});

describe('metrics', () => {
  it('money figures come from the ledger; ranges validate; the launch target shows', async () => {
    const { as, backend } = setup();
    const ola = await as('super_admin');
    const m = await ola.metrics({ range: '30d' });
    expect(m.groups.map((g) => g.key)).toEqual(['money', 'orders', 'payouts', 'people']);
    const gmv = m.groups[0]!.metrics.find((x) => x.key === 'gmv')!;
    const j = await backend.earnings.ledger();
    const from = Date.parse(`${m.range.from}T00:00:00+01:00`);
    const to = Date.parse(`${m.range.to}T00:00:00+01:00`) + 86_400_000;
    const expected = j.postings
      .filter((p) => p.kind === 'sale' && p.at >= from && p.at < to)
      .flatMap((p) => p.lines)
      .filter((l) => l.account === 'payments_clearing')
      .reduce((t, l) => t + l.debit, 0);
    expect(gmv.value).toEqual({ amountKobo: expected, currency: 'NGN' });
    const target = m.groups[3]!.metrics.find((x) => x.key === 'sellers_with_live_product')!;
    expect(target.target?.value).toBe(1000);
    expect(await code(ola.metrics({ range: 'custom', from: '2026-12-01', to: '2026-11-01' }))).toBe(
      'VALIDATION_ERROR',
    );
    const custom = await ola.metrics({ range: 'custom', from: '2026-11-01', to: '2026-11-30' });
    expect(custom.range.label).toBe('2026-11-01 to 2026-11-30');
  });
});

describe('admin accounts', () => {
  it('adds an admin, changes a role, disables and resets two-step; never yourself', async () => {
    const { as } = setup();
    const ola = await as('super_admin');
    const list = await ola.listAdminAccounts();
    const me = list.data.find((a) => a.isYou)!;
    expect(me.can).toEqual({
      changeRole: false,
      disable: false,
      enable: false,
      resetTwoStep: false,
    });
    expect(
      await code(
        ola.changeAdminRole(me.id, {
          role: 'finance',
          reason: REASON,
          expectedVersion: me.version,
        }),
      ),
    ).toBe('SELF_CHANGE_NOT_ALLOWED');
    expect(
      await code(
        ola.adminAccountAction(me.id, 'disable', { reason: REASON, expectedVersion: me.version }),
      ),
    ).toBe('SELF_CHANGE_NOT_ALLOWED');

    const added = await ola.createAdminAccount({
      name: 'Tolu Ade',
      email: 'tolu@nexahub.ng',
      role: 'support',
      reason: REASON,
    });
    expect(added.twoStep).toBe('reset_pending');
    expect(
      await code(
        ola.createAdminAccount({
          name: 'Again',
          email: 'tolu@nexahub.ng',
          role: 'support',
          reason: REASON,
        }),
      ),
    ).toBe('INVALID_STATE');

    // Changing a role signs them out; their next call says so.
    const kemi = await as('moderator');
    const kemiRow = list.data.find((a) => a.email === EMAIL.moderator)!;
    const changed = await ola.changeAdminRole(kemiRow.id, {
      role: 'support',
      reason: REASON,
      expectedVersion: kemiRow.version,
    });
    expect(changed.role).toBe('support');
    expect(await code(kemi.listFeatured())).toBe('SESSION_EXPIRED');
    expect(await code((await as('moderator')).listFeatured())).toBe('FORBIDDEN_ROLE');

    const disabled = await ola.adminAccountAction(kemiRow.id, 'disable', {
      reason: REASON,
      expectedVersion: changed.version,
    });
    expect(disabled.status).toBe('disabled');
    expect(await code(as('moderator'))).not.toBe('OK');
    const enabled = await ola.adminAccountAction(kemiRow.id, 'enable', {
      reason: REASON,
      expectedVersion: disabled.version,
    });
    const reset = await ola.adminAccountAction(kemiRow.id, 'reset-two-step', {
      reason: REASON,
      expectedVersion: enabled.version,
    });
    expect(reset.twoStep).toBe('reset_pending');
  });

  it('the last active super-admin can’t be demoted or disabled', async () => {
    const { as } = setup();
    const ola = await as('super_admin');
    const second = await ola.createAdminAccount({
      name: 'Second Super',
      email: 'super2@nexahub.ng',
      role: 'super_admin',
      reason: REASON,
    });
    const other = await as('super2@nexahub.ng');
    const olaRow = (await other.listAdminAccounts()).data.find(
      (a) => a.email === EMAIL.super_admin,
    )!;
    expect(olaRow.can.disable).toBe(true);
    // Ola demotes the second super-admin; now Ola is the last one.
    await ola.changeAdminRole(second.id, {
      role: 'finance',
      reason: REASON,
      expectedVersion: second.version,
    });
    const olaNow = (await ola.listAdminAccounts()).data.find((a) => a.isYou)!;
    expect(olaNow.role).toBe('super_admin');
    expect(
      (await ola.listAdminAccounts()).data.filter(
        (a) => a.role === 'super_admin' && a.status === 'active',
      ),
    ).toHaveLength(1);
  });
});
