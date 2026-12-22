import type {
  AdminActor,
  AdminChallenge,
  AdminChallengeState,
  AdminPermission,
  AdminRewardClaim,
  Airdrop,
  EarnerLevelKey,
  HoodieSize,
  LeaderboardExclusion,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import type { AirdropRecord, MockAirdropServer } from '../earner/airdrops';
import {
  HOODIE_SIZES,
  type ChallengeRecord,
  type MockChallengeServer,
  type RewardRecord,
} from '../earner/challenges';
import type { MockLeaderboardServer } from '../earner/leaderboards';
import { err, money, naira, ok } from '../earner/shared';
import { categories } from '../fixtures';
import { maskPhoneAdmin, type Account, type MockAdminServer } from './server';

export type GrowthServers = {
  leaderboards: MockLeaderboardServer;
  challenges: MockChallengeServer;
  airdrops: MockAirdropServer;
};

type Auth = string | undefined;
type Query = Map<string, string>;
type Body = Record<string, unknown> | undefined;
type ActionBody = { reason?: unknown; expectedVersion?: unknown } | undefined;

const notFound = (what: string) => err(404, 'NOT_FOUND', `We couldn’t find that ${what}.`);
const invalid = (message: string) => err(400, 'VALIDATION_ERROR', message);
const wrongState = (message: string) => err(409, 'INVALID_STATE', message);
const LEVELS: EarnerLevelKey[] = ['bronze', 'silver', 'gold', 'platinum'];
const DAY = 86_400_000;

/**
 * Admin: the rest of the Earner system (R12 Part B, proposed). Leaderboard exclusions, the
 * challenge builder, the hoodie queue and airdrops. Every change needs its permission, a
 * reason and the current version, and is audited. Airdrops need two different people.
 */
export class AdminEarnerGrowthPart {
  constructor(private readonly core: MockAdminServer) {}

  private get servers(): GrowthServers {
    const s = this.core.options.earnerGrowth;
    if (!s) throw new Error('No mock Earner growth servers');
    return s;
  }

  /** Permission, then the reason and version of a change to something that exists. */
  private change(auth: Auth, permission: AdminPermission, body: ActionBody, version: number) {
    const who = this.core.guard(auth, permission);
    if ('error' in who) return who;
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason;
    const stale = this.core.checkVersion(body?.expectedVersion, version);
    return stale ? { error: stale } : { account: who.account, reason: reason.reason };
  }

  private async person(userId: string) {
    const ref = await this.core.partC.sellerRef(userId);
    const store = await this.core.options.stores?.findStoreRecordByOwner(userId);
    return {
      userId,
      name: ref.name === userId ? (store?.name ?? userId) : ref.name,
      storeName: ref.storeName ?? store?.name ?? null,
    };
  }

  private async paged<T, V>(rows: T[], query: Query, view: (row: T) => Promise<V>) {
    const page = this.core.page(rows, query);
    if ('error' in page) return page;
    return { data: await Promise.all(page.data.map(view)), nextCursor: page.nextCursor };
  }

  // ── Leaderboard exclusions ────────────────────────────────────────────────

  private async exclusionView(x: {
    userId: string;
    reason: string;
    by: AdminActor;
    at: number;
    version: number;
  }): Promise<LeaderboardExclusion> {
    return { ...x, ...(await this.person(x.userId)), at: this.core.iso(x.at) };
  }

  async listExclusions(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'leaderboards.view');
    if ('error' in who) return who.error;
    const rows = await this.servers.leaderboards.exclusions();
    const page = await this.paged(rows, query, (x) => this.exclusionView(x));
    return 'error' in page ? page.error : ok(page);
  }

  async exclude(auth: Auth, body: Body): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'leaderboards.exclude');
    if ('error' in who) return who.error;
    const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
    if (!(await this.core.options.stores?.findStoreRecordByOwner(userId))) {
      return notFound('seller');
    }
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    if ((await this.servers.leaderboards.exclusions()).some((x) => x.userId === userId)) {
      return wrongState('This seller is already left out.');
    }
    const actor = this.core.actor(who.account);
    const x = await this.servers.leaderboards.exclude(userId, reason.reason, actor);
    const view = await this.exclusionView(x);
    this.core.audit(
      who.account,
      'leaderboards.exclude',
      { type: 'earner', id: userId, label: view.name },
      null,
      { excluded: true },
      reason.reason,
    );
    return ok(view, 201);
  }

  async include(auth: Auth, userId: string, body: ActionBody): Promise<MockResult<unknown>> {
    const x = (await this.servers.leaderboards.exclusions()).find((e) => e.userId === userId);
    const who = this.change(auth, 'leaderboards.exclude', body, x?.version ?? 0);
    if (!x && !('error' in this.core.guard(auth, 'leaderboards.exclude'))) {
      return notFound('exclusion');
    }
    if ('error' in who) return who.error;
    const view = await this.exclusionView(x!);
    await this.servers.leaderboards.include(userId);
    this.core.audit(
      who.account,
      'leaderboards.include',
      { type: 'earner', id: userId, label: view.name },
      { excluded: true },
      { excluded: false },
      who.reason,
    );
    return ok(view);
  }

  // ── Challenges ────────────────────────────────────────────────────────────

  private stateOf(c: ChallengeRecord): AdminChallengeState {
    return c.published ? this.servers.challenges.statusOf(c) : 'draft';
  }

  private async challengeView(c: ChallengeRecord, account: Account): Promise<AdminChallenge> {
    const { challenges } = this.servers;
    const state = this.stateOf(c);
    const edit = this.core.can(account.role, 'challenges.edit');
    return {
      id: c.id,
      state,
      name: c.name,
      description: c.description,
      metric: c.metric,
      target: c.target,
      startsAt: this.core.iso(c.startsAt),
      endsAt: this.core.iso(c.endsAt),
      eligibility: c.eligibility,
      rewardType: c.rewardType,
      rewardTitle: c.rewardTitle,
      rewardDescription: c.rewardDescription,
      winnerLimit: c.winnerLimit,
      goalLabel: challenges.goalLabel(c),
      participants: challenges.participantIds(c.id).length,
      reached: challenges.reachedCount(c),
      winners: await Promise.all(
        challenges.winnersOf(c.id).map(async (w) => ({
          ...(await this.person(w.userId)),
          place: w.place,
          reachedAt: this.core.iso(w.reachedAt),
          rewardStatus: challenges.rewardFor(c.id, w.userId)?.status ?? null,
        })),
      ),
      endedEarly: c.endedEarly,
      can: {
        edit: edit && state === 'draft',
        publish: edit && state === 'draft',
        end: edit && state === 'active',
      },
      version: c.version,
    };
  }

  async listChallenges(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'challenges.view');
    if ('error' in who) return who.error;
    await this.servers.challenges.adminReady();
    const state = query.get('state');
    const rows = this.servers.challenges.all().filter((c) => !state || this.stateOf(c) === state);
    const page = await this.paged(rows, query, (c) => this.challengeView(c, who.account));
    return 'error' in page ? page.error : ok(page);
  }

  async getChallenge(auth: Auth, id: string): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'challenges.view');
    if ('error' in who) return who.error;
    await this.servers.challenges.adminReady();
    const c = this.servers.challenges.find(id);
    return c ? ok(await this.challengeView(c, who.account)) : notFound('challenge');
  }

  private challengeFields(body: Body) {
    const b = body ?? {};
    const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const strings = (v: unknown) =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    const name = text(b.name);
    const description = text(b.description);
    const rewardTitle = text(b.rewardTitle);
    const rewardDescription = text(b.rewardDescription);
    const startsAt = Date.parse(text(b.startsAt));
    const endsAt = Date.parse(text(b.endsAt));
    const e = (b.eligibility ?? {}) as Record<string, unknown>;
    const levels = strings(e.levels) as EarnerLevelKey[];
    const categorySlugs = strings(e.categorySlugs);
    const limit = b.winnerLimit ?? null;
    const whole = (v: unknown): v is number =>
      typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 1e12;
    const problem =
      name.length < 3 || name.length > 60
        ? 'The name must be 3–60 characters.'
        : description.length < 10 || description.length > 500
          ? 'The description must be 10–500 characters.'
          : b.metric !== 'sales_count' && b.metric !== 'sales_volume'
            ? 'Choose what counts: number of sales or sales volume.'
            : !whole(b.target)
              ? 'The target must be a whole number above 0.'
              : Number.isNaN(startsAt) || Number.isNaN(endsAt) || endsAt - startsAt < DAY
                ? 'The end must be at least one day after the start.'
                : !['badge', 'hoodie', 'airdrop', 'featured_slot'].includes(text(b.rewardType))
                  ? 'Choose a reward.'
                  : rewardTitle.length < 3 || rewardTitle.length > 60
                    ? 'The reward title must be 3–60 characters.'
                    : rewardDescription.length > 200
                      ? 'Keep the reward description under 200 characters.'
                      : limit !== null && !whole(limit)
                        ? 'The winner limit must be a whole number, or empty.'
                        : strings(e.campusSlugs).length
                          ? 'Campuses aren’t available yet.'
                          : levels.some((l) => !LEVELS.includes(l))
                            ? 'Unknown level.'
                            : categorySlugs.some((s) => !categories.some((c) => c.slug === s))
                              ? 'Unknown category.'
                              : null;
    if (problem) return { error: invalid(problem) };
    return {
      fields: {
        name,
        description,
        metric: b.metric as ChallengeRecord['metric'],
        target: b.target as number,
        startsAt,
        endsAt,
        eligibility: { categorySlugs, campusSlugs: [], levels },
        rewardType: b.rewardType as ChallengeRecord['rewardType'],
        rewardTitle,
        rewardDescription,
        winnerLimit: limit as number | null,
      },
    };
  }

  private auditChallenge(
    account: Account,
    action: string,
    c: ChallengeRecord,
    before: Record<string, unknown> | null,
    reason: string | null,
  ) {
    this.core.audit(
      account,
      `challenges.${action}`,
      { type: 'challenge', id: c.id, label: c.name },
      before,
      {
        state: this.stateOf(c),
        target: c.target,
        rewardType: c.rewardType,
        endsAt: this.core.iso(c.endsAt),
      },
      reason,
    );
  }

  async createChallenge(auth: Auth, body: Body): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'challenges.edit');
    if ('error' in who) return who.error;
    await this.servers.challenges.adminReady();
    const parsed = this.challengeFields(body);
    if (parsed.error) return parsed.error;
    const c = await this.servers.challenges.saveDraft(null, parsed.fields);
    this.auditChallenge(who.account, 'create', c, null, null);
    return ok(await this.challengeView(c, who.account), 201);
  }

  async updateChallenge(auth: Auth, id: string, body: Body): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'challenges.edit');
    if ('error' in who) return who.error;
    await this.servers.challenges.adminReady();
    const old = this.servers.challenges.find(id);
    if (!old) return notFound('challenge');
    const stale = this.core.checkVersion(body?.expectedVersion, old.version);
    if (stale) return stale;
    if (old.published) return wrongState('A published challenge can’t be edited.');
    const parsed = this.challengeFields(body);
    if (parsed.error) return parsed.error;
    const c = await this.servers.challenges.saveDraft(id, parsed.fields);
    this.auditChallenge(who.account, 'edit', c, { target: old.target }, null);
    return ok(await this.challengeView(c, who.account));
  }

  async actOnChallenge(
    auth: Auth,
    id: string,
    action: string,
    body: ActionBody,
  ): Promise<MockResult<unknown>> {
    const allowed = this.core.guard(auth, 'challenges.edit');
    if ('error' in allowed) return allowed.error;
    const { challenges } = this.servers;
    await challenges.adminReady();
    const c = challenges.find(id);
    if (!c || (action !== 'publish' && action !== 'end')) return notFound('challenge');
    const who = this.change(auth, 'challenges.edit', body, c.version);
    if ('error' in who) return who.error;
    const before = this.stateOf(c);
    if (action === 'publish') {
      if (before !== 'draft') return wrongState('This challenge is already published.');
      if (c.endsAt <= challenges.now())
        return wrongState('The end date has passed. Edit it first.');
      const needs = !this.core.flagOn('challenges')
        ? 'Challenges'
        : c.eligibility.levels.length && !this.core.flagOn('earnerLevels')
          ? 'Earner levels'
          : c.rewardType === 'hoodie' && !this.core.flagOn('rewards')
            ? 'Rewards'
            : c.rewardType === 'airdrop' && !this.core.flagOn('airdrops')
              ? 'Airdrops'
              : null;
      if (needs) return wrongState(`Turn on the ${needs} flag first: this challenge needs it.`);
      await challenges.publish(c);
    } else {
      if (before !== 'active') return wrongState('Only a running challenge can be ended early.');
      await challenges.end(c);
    }
    this.auditChallenge(who.account, action, c, { state: before }, who.reason);
    return ok(await this.challengeView(c, who.account));
  }

  // ── Reward claims (the hoodie queue) ──────────────────────────────────────

  private async claimView(r: RewardRecord, account: Account): Promise<AdminRewardClaim> {
    const c = this.servers.challenges.find(r.challengeId)!;
    const act = this.core.can(account.role, 'rewards.act');
    return {
      id: r.id,
      ...(await this.person(r.userId)),
      challengeName: c.name,
      title: c.rewardTitle,
      status: r.status,
      size: r.size,
      // The address is needed to send it; the phone stays masked, like everywhere in the panel.
      address: r.address && { ...r.address, phone: maskPhoneAdmin(r.address.phone) },
      trackingNote: r.trackingNote,
      steps: this.servers.challenges.stepsOf(r),
      can: {
        confirmAddress: act && r.status === 'claimed',
        ship: act && r.status === 'address_confirmed',
        deliver: act && r.status === 'shipped',
      },
      version: r.version,
    };
  }

  async listClaims(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'rewards.view');
    if ('error' in who) return who.error;
    await this.servers.challenges.adminReady();
    const status = query.get('status');
    const rows = this.servers.challenges.claims().filter((r) => !status || r.status === status);
    const page = await this.paged(rows, query, (r) => this.claimView(r, who.account));
    return 'error' in page ? page.error : ok(page);
  }

  async actOnClaim(
    auth: Auth,
    id: string,
    action: string,
    body: (ActionBody & { trackingNote?: unknown }) | undefined,
  ): Promise<MockResult<unknown>> {
    const allowed = this.core.guard(auth, 'rewards.act');
    if ('error' in allowed) return allowed.error;
    const { challenges } = this.servers;
    await challenges.adminReady();
    const r = challenges.findClaim(id);
    const step = (
      {
        'confirm-address': { from: 'claimed', to: 'address_confirmed' },
        ship: { from: 'address_confirmed', to: 'shipped' },
        deliver: { from: 'shipped', to: 'delivered' },
      } as const
    )[action as 'ship'];
    if (!r || !step) return notFound('claim');
    const who = this.change(auth, 'rewards.act', body, r.version);
    if ('error' in who) return who.error;
    if (r.status !== step.from) return wrongState('This claim is at another step.');
    const note = typeof body?.trackingNote === 'string' ? body.trackingNote.trim() : '';
    if (action === 'ship' && (note.length < 3 || note.length > 200)) {
      return invalid('Write a tracking note (3–200 characters). The seller sees it.');
    }
    await challenges.moveClaim(r, step.to, action === 'ship' ? note : undefined);
    const view = await this.claimView(r, who.account);
    this.core.audit(
      who.account,
      `rewards.${action.replace('-', '_')}`,
      { type: 'reward_claim', id: r.id, label: `${view.title} · ${view.name}` },
      { status: step.from },
      { status: step.to },
      who.reason,
    );
    return ok(view);
  }

  async getStock(auth: Auth): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'rewards.view');
    if ('error' in who) return who.error;
    await this.servers.challenges.adminReady();
    return ok(this.servers.challenges.stock());
  }

  async setStock(auth: Auth, body: (ActionBody & { items?: unknown }) | undefined) {
    await this.servers.challenges.adminReady();
    const before = this.servers.challenges.stock();
    const who = this.change(auth, 'rewards.act', body, before.version);
    if ('error' in who) return who.error;
    const items = (Array.isArray(body?.items) ? body.items : []) as {
      size: HoodieSize;
      stock: number;
    }[];
    const fine = items.every(
      (i) =>
        HOODIE_SIZES.includes(i?.size) &&
        Number.isInteger(i.stock) &&
        i.stock >= 0 &&
        i.stock <= 100_000,
    );
    if (!items.length || !fine) return invalid('Each size needs a whole number, 0 or more.');
    await this.servers.challenges.setStock(items);
    const after = this.servers.challenges.stock();
    this.core.audit(
      who.account,
      'rewards.set_stock',
      { type: 'reward_stock', id: 'hoodie', label: 'Hoodie stock' },
      { items: before.items },
      { items: after.items },
      who.reason,
    );
    return ok(after);
  }

  // ── Airdrops (two people) ─────────────────────────────────────────────────

  private async airdropView(a: AirdropRecord, account: Account): Promise<Airdrop> {
    const mayDecide =
      a.status === 'pending' &&
      this.core.can(account.role, 'airdrops.approve') &&
      a.proposedBy.id !== account.id;
    const journal = a.status === 'sent' ? await this.core.options.earnings?.ledger() : undefined;
    return {
      id: a.id,
      status: a.status,
      amount: money(a.amountKobo),
      total: money(a.amountKobo * a.sellerIds.length),
      recipients: await Promise.all(
        a.sellerIds.map(async (id) => ({
          ...(await this.person(id)),
          postingId: journal?.postings.find((p) => p.key === `airdrop:${a.id}:${id}`)?.id ?? null,
        })),
      ),
      sellerReason: a.sellerReason,
      reason: a.reason,
      challengeId: a.challengeId,
      proposedBy: a.proposedBy,
      proposedAt: this.core.iso(a.proposedAt),
      expiresAt: this.core.iso(a.expiresAt),
      decidedBy: a.decidedBy,
      decidedAt: a.decidedAt ? this.core.iso(a.decidedAt) : null,
      decisionReason: a.decisionReason,
      can: { approve: mayDecide, reject: mayDecide },
      version: a.version,
    };
  }

  async listAirdrops(auth: Auth, query: Query): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'airdrops.view');
    if ('error' in who) return who.error;
    const { airdrops } = this.servers;
    const status = query.get('status');
    const rows = (await airdrops.all()).filter((a) => !status || a.status === status);
    const page = await this.paged(rows, query, (a) => this.airdropView(a, who.account));
    return 'error' in page ? page.error : ok({ budget: await airdrops.budget(), ...page });
  }

  async getAirdrop(auth: Auth, id: string): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'airdrops.view');
    if ('error' in who) return who.error;
    const a = await this.servers.airdrops.find(id);
    return a ? ok(await this.airdropView(a, who.account)) : notFound('airdrop');
  }

  async proposeAirdrop(auth: Auth, body: Body): Promise<MockResult<unknown>> {
    const who = this.core.guard(auth, 'airdrops.propose');
    if ('error' in who) return who.error;
    const { airdrops, challenges } = this.servers;
    if (!airdrops.on()) return wrongState('Turn on the Airdrops flag first.');
    const listed = Array.isArray(body?.sellerIds) ? body.sellerIds : [];
    const sellerIds = [...new Set(listed.filter((s): s is string => typeof s === 'string'))];
    if (!sellerIds.length || sellerIds.length !== listed.length || sellerIds.length > 200) {
      return invalid('Choose 1 to 200 different sellers.');
    }
    for (const id of sellerIds) {
      if (!(await this.core.options.stores?.findStoreRecordByOwner(id))) {
        return invalid(`We couldn’t find the seller “${id}”.`);
      }
      if (this.core.statusOf(id) === 'suspended') return invalid('One of them is suspended.');
    }
    const amount = body?.amountKobo;
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1) {
      return invalid('The amount must be a whole number of kobo above 0.');
    }
    const sellerReason = typeof body?.sellerReason === 'string' ? body.sellerReason.trim() : '';
    if (sellerReason.length < 3 || sellerReason.length > 60) {
      return invalid('Write what it is for, as the seller will read it (3–60 characters).');
    }
    const key = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    if (key.length < 8 || key.length > 100) {
      return invalid('idempotencyKey is required (8–100 characters).');
    }
    const challengeId = typeof body?.challengeId === 'string' ? body.challengeId : null;
    if (challengeId) {
      await challenges.adminReady();
      const winners = challenges.winnersOf(challengeId).map((w) => w.userId);
      if (sellerIds.some((id) => !winners.includes(id))) {
        return invalid('Only winners of that challenge can be on this list.');
      }
    }
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const made = await airdrops.propose(
      {
        amountKobo: amount,
        sellerIds,
        sellerReason,
        reason: reason.reason,
        challengeId,
        idempotencyKey: key,
      },
      this.core.actor(who.account),
    );
    if ('error' in made) return made.error;
    const view = await this.airdropView(made.airdrop, who.account);
    if (!made.repeated) this.auditAirdrop(who.account, 'propose', view, null, reason.reason);
    return ok(view, 201);
  }

  private auditAirdrop(
    account: Account,
    action: string,
    a: Airdrop,
    before: Record<string, unknown> | null,
    reason: string,
  ) {
    this.core.audit(
      account,
      `airdrops.${action}`,
      {
        type: 'airdrop',
        id: a.id,
        label: `${naira(a.amount.amountKobo)} × ${a.recipients.length}`,
      },
      before,
      {
        status: a.status,
        amountKobo: a.amount.amountKobo,
        sellerIds: a.recipients.map((r) => r.userId),
      },
      reason,
    );
  }

  async decideAirdrop(
    auth: Auth,
    id: string,
    decision: string,
    body: ActionBody,
  ): Promise<MockResult<unknown>> {
    const allowed = this.core.guard(auth, 'airdrops.approve');
    if ('error' in allowed) return allowed.error;
    const { airdrops } = this.servers;
    const a = await airdrops.find(id);
    if (!a || (decision !== 'approve' && decision !== 'reject')) return notFound('airdrop');
    if (!airdrops.on()) return wrongState('Turn on the Airdrops flag first.');
    if (a.status === 'expired') return wrongState('This proposal expired. Propose it again.');
    if (a.status !== 'pending') {
      return err(409, 'ALREADY_DECIDED', 'This was already decided by another admin.');
    }
    if (a.proposedBy.id === allowed.account.id) {
      return err(
        403,
        'SELF_APPROVAL_NOT_ALLOWED',
        'Someone other than the person who proposed it has to decide this.',
      );
    }
    const who = this.change(auth, 'airdrops.approve', body, a.version);
    if ('error' in who) return who.error;
    const done = await airdrops.decide(a, decision, who.reason, this.core.actor(who.account));
    if ('error' in done) return done.error;
    const view = await this.airdropView(done.airdrop, who.account);
    this.auditAirdrop(who.account, decision, view, { status: 'pending' }, who.reason);
    return ok(view);
  }
}
