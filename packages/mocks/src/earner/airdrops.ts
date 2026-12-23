import type { AdminActor, AirdropStatus, MyAirdrop } from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import type { MockEarningsServer } from '../earnings/server';
import { monthKey } from './months';
import { DAY, err, GrowthServer, iso, money, naira, ok, type GrowthOptions } from './shared';
import { featureOff } from '../feature-off';

/**
 * R12 Part B airdrops (M4; all proposed): real money from Nexa's marketing budget to sellers.
 *
 * - One admin proposes, a DIFFERENT one approves (checked by the admin mock). Approving posts
 *   one balanced entry per seller (marketing budget → seller available), idempotent on
 *   airdrop + seller, so approving twice or retrying never pays twice.
 * - Three caps, checked when it is proposed and again just before the money moves.
 * - In Earnings it is an `airdrop` entry. It is never a sale, so levels, leaderboards and
 *   challenges can't see it. Undoing one is a ledger adjustment.
 */

/** Placeholders (R12, approved with the plan; not final). */
export const AIRDROP_CAPS = {
  perAirdropKobo: 5_000_000,
  perSellerMonthlyKobo: 10_000_000,
  monthlyKobo: 100_000_000,
} as const;
export const AIRDROP_EXPIRY_DAYS = 7;

export type AirdropRecord = {
  id: string;
  status: AirdropStatus;
  amountKobo: number;
  sellerIds: string[];
  sellerReason: string;
  reason: string;
  challengeId: string | null;
  proposedBy: AdminActor;
  proposedAt: number;
  expiresAt: number;
  decidedBy: AdminActor | null;
  decidedAt: number | null;
  decisionReason: string | null;
  idempotencyKey: string;
  version: number;
};

type Db = {
  airdrops: Record<string, AirdropRecord>;
  /** `airdropId:userId` whose celebration was shown. */
  seen: string[];
  seeded: boolean;
  seq: number;
};

type Fail = { error: MockResult<never> };
const over = (message: string): Fail => ({ error: err(409, 'AIRDROP_CAP_EXCEEDED', message) });
const FEMI: AdminActor = { id: 'adm_femi', name: 'Femi Ojo', role: 'finance' };
const OLA: AdminActor = { id: 'adm_ola', name: 'Ola Danjuma', role: 'super_admin' };

export class MockAirdropServer extends GrowthServer<Db> {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    protected override readonly options: GrowthOptions & { earnings: MockEarningsServer },
  ) {
    super(options);
  }

  protected fresh(): Db {
    return { airdrops: {}, seen: [], seeded: false, seq: 1 };
  }

  on() {
    return this.options.flagOn('airdrops');
  }

  /** Fixtures (once the flag is on): two past airdrops, really posted, and one waiting. */
  private async ready() {
    await this.ensureLoaded();
    if (this.on() && !this.db.seeded) {
      this.db.seeded = true;
      const start = this.options.earner.startedAt();
      const make = (
        id: string,
        daysAgo: number,
        sellerIds: string[],
        amountKobo: number,
        sellerReason: string,
        sent: boolean,
      ) => {
        const at = start - daysAgo * DAY;
        this.db.airdrops[id] = {
          id,
          status: sent ? 'sent' : 'pending',
          amountKobo,
          sellerIds,
          sellerReason,
          reason: `Agreed reward for ${sellerReason}.`,
          challengeId: null,
          proposedBy: FEMI,
          proposedAt: at,
          expiresAt: at + AIRDROP_EXPIRY_DAYS * DAY,
          decidedBy: sent ? OLA : null,
          decidedAt: sent ? at : null,
          decisionReason: sent ? 'Checked against the winners list.' : null,
          idempotencyKey: `fixture-${id}`,
          version: sent ? 2 : 1,
        };
      };
      make(
        'air_fx_1',
        70,
        ['usr_kola', 'usr_zainab'],
        2_000_000,
        'the launch week challenge',
        true,
      );
      make('air_fx_2', 38, ['usr_tobi'], 1_000_000, 'helping new sellers', true);
      make('air_fx_3', 1, ['usr_adaeze'], 1_500_000, 'being an early Earner', false);
      for (const a of Object.values(this.db.airdrops)) {
        if (a.status !== 'sent') continue;
        await this.post(a, a.decidedAt!);
        this.db.seen.push(...a.sellerIds.map((s) => `${a.id}:${s}`));
      }
      await this.persist();
    }
    let changed = false;
    for (const a of Object.values(this.db.airdrops)) {
      if (a.status === 'pending' && a.expiresAt <= this.now()) {
        a.status = 'expired';
        a.version += 1;
        changed = true;
      }
    }
    if (changed) await this.persist();
  }

  private async post(a: AirdropRecord, at = this.now()) {
    for (const sellerId of a.sellerIds) {
      await this.options.earnings.applyAirdrop({
        id: a.id,
        sellerId,
        amountKobo: a.amountKobo,
        note: `Nexa airdrop for ${a.sellerReason}`,
        at,
      });
    }
  }

  // ── Caps ──────────────────────────────────────────────────────────────────

  private inThisMonth(ms: number | null) {
    return ms !== null && monthKey(ms) === monthKey(this.now());
  }

  private sums(sellerId?: string) {
    let sent = 0;
    let waiting = 0;
    for (const a of Object.values(this.db.airdrops)) {
      const n = sellerId ? (a.sellerIds.includes(sellerId) ? 1 : 0) : a.sellerIds.length;
      if (a.status === 'sent' && this.inThisMonth(a.decidedAt)) sent += n * a.amountKobo;
      if (a.status === 'pending') waiting += n * a.amountKobo;
    }
    return { sent, waiting };
  }

  async budget() {
    await this.ready();
    const { sent, waiting } = this.sums();
    return {
      perAirdropCap: money(AIRDROP_CAPS.perAirdropKobo),
      perSellerMonthlyCap: money(AIRDROP_CAPS.perSellerMonthlyKobo),
      monthlyCap: money(AIRDROP_CAPS.monthlyKobo),
      sentThisMonth: money(sent),
      waiting: money(waiting),
      remaining: money(Math.max(0, AIRDROP_CAPS.monthlyKobo - sent - waiting)),
    };
  }

  /** Proposing also counts what is waiting; approving counts only what was really sent. */
  private capProblem(sellerIds: string[], amountKobo: number, countWaiting: boolean): Fail | null {
    if (amountKobo > AIRDROP_CAPS.perAirdropKobo) {
      return over(`That is over the ${naira(AIRDROP_CAPS.perAirdropKobo)} limit for one airdrop.`);
    }
    for (const id of sellerIds) {
      const s = this.sums(id);
      if (
        s.sent + (countWaiting ? s.waiting : 0) + amountKobo >
        AIRDROP_CAPS.perSellerMonthlyKobo
      ) {
        return over(
          `A seller can get at most ${naira(AIRDROP_CAPS.perSellerMonthlyKobo)} in airdrops a month. This would go over it.`,
        );
      }
    }
    const all = this.sums();
    const total = sellerIds.length * amountKobo;
    if (all.sent + (countWaiting ? all.waiting : 0) + total > AIRDROP_CAPS.monthlyKobo) {
      return over(`This would go over the monthly budget of ${naira(AIRDROP_CAPS.monthlyKobo)}.`);
    }
    return null;
  }

  // ── Admin (the caller checks roles and reasons, and audits) ───────────────

  async all() {
    await this.ready();
    return Object.values(this.db.airdrops).sort((a, b) => b.proposedAt - a.proposedAt);
  }

  async find(id: string) {
    await this.ready();
    return this.db.airdrops[id] ?? null;
  }

  async propose(
    fields: Pick<
      AirdropRecord,
      'amountKobo' | 'sellerIds' | 'sellerReason' | 'reason' | 'challengeId' | 'idempotencyKey'
    >,
    by: AdminActor,
  ): Promise<Fail | { airdrop: AirdropRecord; repeated: boolean }> {
    await this.ready();
    const same = Object.values(this.db.airdrops).find(
      (a) => a.idempotencyKey === fields.idempotencyKey && a.proposedBy.id === by.id,
    );
    if (same) return { airdrop: same, repeated: true };
    const capped = this.capProblem(fields.sellerIds, fields.amountKobo, true);
    if (capped) return capped;
    const now = this.now();
    const airdrop: AirdropRecord = {
      ...fields,
      id: `air_${(this.db.seq++).toString(36)}${now.toString(36)}`,
      status: 'pending',
      proposedBy: by,
      proposedAt: now,
      expiresAt: now + AIRDROP_EXPIRY_DAYS * DAY,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      version: 1,
    };
    this.db.airdrops[airdrop.id] = airdrop;
    await this.persist();
    return { airdrop, repeated: false };
  }

  /** One decision at a time, so two approvals can't both fit under the last of the budget. */
  decide(
    a: AirdropRecord,
    decision: 'approve' | 'reject',
    reason: string,
    by: AdminActor,
  ): Promise<Fail | { airdrop: AirdropRecord }> {
    const run = this.queue.then(() => this.settle(a, decision, reason, by));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async settle(
    a: AirdropRecord,
    decision: 'approve' | 'reject',
    reason: string,
    by: AdminActor,
  ): Promise<Fail | { airdrop: AirdropRecord }> {
    if (a.status !== 'pending') {
      return { error: err(409, 'ALREADY_DECIDED', 'This was already decided by another admin.') };
    }
    if (decision === 'approve') {
      const blocked = a.sellerIds.find((id) => this.options.suspended(id));
      if (blocked) {
        return { error: err(409, 'INVALID_STATE', 'One of these sellers is suspended.') };
      }
      const capped = this.capProblem(a.sellerIds, a.amountKobo, false);
      if (capped) return capped;
      await this.post(a);
    }
    a.status = decision === 'approve' ? 'sent' : 'rejected';
    a.decidedBy = by;
    a.decidedAt = this.now();
    a.decisionReason = reason;
    a.version += 1;
    await this.persist();
    if (a.status === 'sent') {
      for (const userId of a.sellerIds) {
        await this.notify({
          event: 'airdrop_received',
          userId,
          target: { type: 'earnings', id: null },
          amountKobo: a.amountKobo,
          detail: a.sellerReason,
        });
      }
    }
    return { airdrop: a };
  }

  // ── Seller endpoints ──────────────────────────────────────────────────────

  private async start(authorization: string | undefined) {
    if (!this.on()) return { error: featureOff('Airdrops aren’t available yet.') };
    const found = await this.seller(authorization, 'Airdrops are for sellers.');
    if (!found.error) await this.ready();
    return found;
  }

  private view(a: AirdropRecord, userId: string): MyAirdrop {
    return {
      id: a.id,
      amount: money(a.amountKobo),
      reason: a.sellerReason,
      message: `Nexa sent you ${naira(a.amountKobo)} for ${a.sellerReason}.`,
      sentAt: iso(a.decidedAt!),
      seen: this.db.seen.includes(`${a.id}:${userId}`),
    };
  }

  /** GET /v1/me/airdrops */
  async mine(authorization: string | undefined): Promise<MockResult<MyAirdrop[]>> {
    const { user, error } = await this.start(authorization);
    if (error) return error;
    return ok(
      Object.values(this.db.airdrops)
        .filter((a) => a.status === 'sent' && a.sellerIds.includes(user.id))
        .sort((a, b) => b.decidedAt! - a.decidedAt!)
        .map((a) => this.view(a, user.id)),
    );
  }

  /** POST /v1/me/airdrops/{id}/seen */
  async markSeen(authorization: string | undefined, id: string): Promise<MockResult<MyAirdrop>> {
    const { user, error } = await this.start(authorization);
    if (error) return error;
    const a = this.db.airdrops[id];
    if (!a || a.status !== 'sent' || !a.sellerIds.includes(user.id)) {
      return err(404, 'NOT_FOUND', 'We couldn’t find that airdrop.');
    }
    const key = `${id}:${user.id}`;
    if (!this.db.seen.includes(key)) {
      this.db.seen.push(key);
      await this.persist();
    }
    return ok(this.view(a, user.id));
  }

  /** Dev settings: what the admin panel does in two steps, through the same code. */
  async devSend(sellerId: string, amountKobo: number, sellerReason: string) {
    const made = await this.propose(
      {
        amountKobo,
        sellerIds: [sellerId],
        sellerReason,
        reason: 'Sent from Dev settings (mock).',
        challengeId: null,
        idempotencyKey: `dev-${this.now()}-${this.db.seq}`,
      },
      FEMI,
    );
    if ('error' in made) return made;
    return this.decide(made.airdrop, 'approve', 'Approved from Dev settings (mock).', OLA);
  }
}
