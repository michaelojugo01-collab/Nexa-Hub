import type {
  Address,
  AdminChallengeInput,
  Challenge,
  ChallengeProgress,
  ChallengeResult,
  ChallengeStatus,
  ChallengeSummary,
  ChallengeWinner,
  HoodieSize,
  MyReward,
  RewardClaimRequest,
  RewardClaimStatus,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import { categories } from '../fixtures';
import type { MockLeaderboardServer } from './leaderboards';
import { levelDef } from './levels';
import { fixtureChallenges, FIXTURE_CLAIMS, FIXTURE_STOCK } from './part-b-fixtures';
import type { CountedOrder } from './server';
import { err, GrowthServer, iso, naira, ok, type GrowthOptions } from './shared';
import { featureOff } from '../feature-off';

/**
 * R12 Part B challenges and rewards (M3; all proposed).
 *
 * - Opt-in. Sales count from the challenge's start (not from joining) by the level rules, so
 *   linked, refunded and fraud-excluded orders never count.
 * - 50% and 90% are each announced once, whatever happens to the figure afterwards.
 * - Winners are settled once, when the challenge ends: everyone at the target, or the first N
 *   to get there. A refund after that doesn't undo a win.
 * - A hoodie win makes one reward, claimed once. The size leaves the stock with the claim and
 *   the address is copied. Everything after that is Nexa's manual queue.
 */

export const MILESTONES = [50, 90] as const;
export const HOODIE_SIZES: HoodieSize[] = ['S', 'M', 'L', 'XL', 'XXL'];

export type ChallengeRecord = Omit<
  AdminChallengeInput,
  'startsAt' | 'endsAt' | 'expectedVersion'
> & {
  id: string;
  startsAt: number;
  endsAt: number;
  published: boolean;
  endedEarly: boolean;
  version: number;
};
export type WinnerRecord = { userId: string; place: number; reachedAt: number };
type Participant = { joinedAt: number; told: number[]; toldStart: boolean };
export type RewardRecord = {
  id: string;
  userId: string;
  challengeId: string;
  wonAt: number;
  status: RewardClaimStatus;
  size: HoodieSize | null;
  address: Address | null;
  trackingNote: string | null;
  at: Partial<Record<RewardClaimStatus, number>>;
  version: number;
};

type Db = {
  challenges: Record<string, ChallengeRecord>;
  participants: Record<string, Record<string, Participant>>;
  winners: Record<string, WinnerRecord[]>;
  rewards: Record<string, RewardRecord>;
  stock: Record<HoodieSize, number>;
  stockVersion: number;
  seeded: boolean;
  seq: number;
};

const CLAIM_STEPS: { key: RewardClaimStatus; label: string }[] = [
  { key: 'claimed', label: 'Claimed' },
  { key: 'address_confirmed', label: 'Address confirmed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
];
const STATUS_LINE: Record<RewardClaimStatus, string> = {
  to_claim: 'Choose your size and where to send it.',
  claimed: 'We’re checking your address. We’ll tell you when it ships.',
  address_confirmed: 'Your address is confirmed. We’re packing it.',
  shipped: 'It’s on the way.',
  delivered: 'Delivered. Wear it well.',
};
const NOT_SELLER = 'Challenges are for sellers.';
const off = () => featureOff('Challenges aren’t available yet.');
const missing = () => err(404, 'NOT_FOUND', 'We couldn’t find that challenge.');
const noReward = () => err(404, 'NOT_FOUND', 'We couldn’t find that reward.');

export type ChallengeOptions = GrowthOptions & {
  leaderboards: MockLeaderboardServer;
  /** R5 address book: one of this person's own addresses. */
  addressOf: (userId: string, addressId: string) => Promise<Address | null>;
};

export class MockChallengeServer extends GrowthServer<Db> {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(protected override readonly options: ChallengeOptions) {
    super(options);
  }

  protected fresh(): Db {
    return {
      challenges: {},
      participants: {},
      winners: {},
      rewards: {},
      stock: { ...FIXTURE_STOCK },
      stockVersion: 1,
      seeded: false,
      seq: 1,
    };
  }

  on() {
    return this.options.flagOn('challenges');
  }
  rewardsOn() {
    return this.options.flagOn('rewards');
  }

  // ── Working things out ────────────────────────────────────────────────────

  statusOf(c: ChallengeRecord): ChallengeStatus {
    const now = this.now();
    return now < c.startsAt ? 'upcoming' : now < c.endsAt ? 'active' : 'ended';
  }

  goalLabel(c: Pick<ChallengeRecord, 'metric' | 'target'>) {
    return c.metric === 'sales_count'
      ? `Complete ${c.target.toLocaleString('en-NG')} sale${c.target === 1 ? '' : 's'}`
      : `Complete ${naira(c.target)} in sales`;
  }

  /** The orders that count, oldest first. */
  private counted(c: ChallengeRecord, userId: string): CountedOrder[] {
    return this.options.earner
      .ordersOf(userId)
      .filter(
        (o) => o.state === 'counted' && o.completedAt >= c.startsAt && o.completedAt < c.endsAt,
      )
      .sort((a, b) => a.completedAt - b.completedAt);
  }

  private standing(c: ChallengeRecord, userId: string) {
    let value = 0;
    let reachedAt: number | null = null;
    for (const o of this.counted(c, userId)) {
      value += c.metric === 'sales_count' ? 1 : o.amountKobo;
      if (reachedAt === null && value >= c.target) reachedAt = o.completedAt;
    }
    return { value, reachedAt, percent: Math.min(100, Math.floor((value / c.target) * 100)) };
  }

  private progress(c: ChallengeRecord, userId: string): ChallengeProgress {
    const { value, percent } = this.standing(c, userId);
    // Past the goal reads as the goal: "10 of 10 sales. Done", never "70 of 10".
    const shown = Math.min(value, c.target);
    const done = percent >= 100 ? '. Done' : '';
    const sales = `${shown.toLocaleString('en-NG')} of ${c.target.toLocaleString('en-NG')} sales${done}`;
    const byCount = c.metric === 'sales_count';
    return {
      percent,
      label: byCount ? sales : `${naira(shown)} of ${naira(c.target)}${done}`,
      hiddenLabel: byCount ? sales : `${percent}% of the goal${done}`,
      milestones: MILESTONES.map((p) => ({ percent: p, reached: percent >= p })),
      reached: percent >= 100,
    };
  }

  private result(c: ChallengeRecord, userId: string): ChallengeResult | null {
    if (this.statusOf(c) !== 'ended') return null;
    const winners = this.db.winners[c.id];
    if (!winners) {
      return {
        state: 'settling',
        title: 'Working out the winners',
        message: 'Check back in a moment.',
        rewardId: null,
      };
    }
    const won = winners.some((w) => w.userId === userId);
    if (!won) {
      const reached = this.standing(c, userId).percent >= 100;
      return {
        state: 'not_won',
        title: 'This one has ended',
        message: reached
          ? 'You reached the goal, but the winner places were already taken.'
          : 'You didn’t reach the goal this time. There’s always another one.',
        rewardId: null,
      };
    }
    const reward = Object.values(this.db.rewards).find(
      (r) => r.challengeId === c.id && r.userId === userId,
    );
    return {
      state: 'won',
      title: 'You won',
      message:
        c.rewardType === 'hoodie'
          ? `${c.rewardTitle} is yours.`
          : c.rewardType === 'airdrop'
            ? `${c.rewardTitle} is yours. We’ll tell you when it lands in your Earnings.`
            : c.rewardType === 'featured_slot'
              ? `${c.rewardTitle} is yours. We’ll be in touch to pick the product.`
              : `The ${c.rewardTitle} badge is yours.`,
      rewardId: reward && this.rewardsOn() ? reward.id : null,
    };
  }

  private summary(c: ChallengeRecord, userId: string): ChallengeSummary {
    const joined = !!this.db.participants[c.id]?.[userId];
    return {
      id: c.id,
      name: c.name,
      status: this.statusOf(c),
      goalLabel: this.goalLabel(c),
      startsAt: iso(c.startsAt),
      endsAt: iso(c.endsAt),
      reward: { type: c.rewardType, title: c.rewardTitle, description: c.rewardDescription },
      joined,
      progress: joined && this.now() >= c.startsAt ? this.progress(c, userId) : null,
      result: joined ? this.result(c, userId) : null,
    };
  }

  private eligibilityWords(c: ChallengeRecord): string[] {
    const { categorySlugs, levels } = c.eligibility;
    const names = categorySlugs.map((s) => categories.find((x) => x.slug === s)?.name ?? s);
    return [
      ...(levels.length ? [`Earner level: ${levels.map((l) => levelDef(l).name).join(', ')}`] : []),
      ...(names.length ? [`Stores in ${names.join(', ')}`] : []),
    ];
  }

  private async whyNot(c: ChallengeRecord, userId: string): Promise<string | null> {
    if (this.options.suspended(userId)) return 'Your account can’t join challenges right now.';
    const store = await this.options.stores.findStoreRecordByOwner(userId);
    if (!store) return 'Create your store first.';
    const { categorySlugs, levels } = c.eligibility;
    const level = this.options.earner.currentLevel(userId);
    if (levels.length && (!level || !levels.includes(level))) {
      return `This challenge is for ${levels.map((l) => levelDef(l).name).join(', ')} sellers.`;
    }
    if (categorySlugs.length && !categorySlugs.includes(store.category?.slug ?? '')) {
      return 'This challenge is for stores in other categories.';
    }
    return null;
  }

  private async detail(c: ChallengeRecord, userId: string): Promise<Challenge> {
    const summary = this.summary(c, userId);
    const reason = summary.joined ? null : await this.whyNot(c, userId);
    return {
      ...summary,
      description: c.description,
      rules: [
        'Sales count from the start date, even if you join later.',
        'A sale counts when it is complete: its hold has ended, or the buyer confirmed it.',
        'Refunded orders and sales between linked accounts don’t count.',
        c.winnerLimit
          ? `The first ${c.winnerLimit} to reach the goal win.`
          : 'Everyone who reaches the goal wins.',
        'Winners are confirmed when the challenge ends.',
      ],
      eligibility: this.eligibilityWords(c),
      eligible: reason === null,
      notEligibleReason: reason,
      canJoin: !summary.joined && reason === null && summary.status !== 'ended',
      hasResults: !!this.db.winners[c.id],
    };
  }

  // ── The clock ─────────────────────────────────────────────────────────────

  tick(): Promise<void> {
    const run = this.queue.then(() => this.advance());
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async advance() {
    if (!this.on() && !this.rewardsOn()) return;
    await this.ensureLoaded();
    await this.options.earner.refresh();
    if (!this.db.seeded) await this.seed();
    if (!this.on()) return;
    const tell: Parameters<typeof this.notify>[0][] = [];
    for (const c of Object.values(this.db.challenges)) {
      if (!c.published || this.db.winners[c.id] || this.now() < c.startsAt) continue;
      const target = { type: 'challenge' as const, id: c.id };
      const active = this.statusOf(c) === 'active';
      for (const [userId, p] of Object.entries(this.db.participants[c.id] ?? {})) {
        if (!p.toldStart) {
          p.toldStart = true;
          if (active) {
            tell.push({ event: 'challenge_started', userId, target, productTitle: c.name });
          }
        }
        if (!active) continue;
        const { percent } = this.standing(c, userId);
        const crossed = MILESTONES.filter((m) => percent >= m && !p.told.includes(m));
        if (!crossed.length) continue;
        p.told.push(...crossed);
        tell.push({
          event: 'challenge_progress',
          userId,
          target,
          productTitle: c.name,
          detail:
            percent >= 100
              ? 'You’ve reached the goal. Winners are confirmed when it ends.'
              : `You’re ${crossed.at(-1)}% of the way there.`,
        });
      }
      if (!active) {
        for (const w of this.settle(c)) {
          tell.push({
            event: 'challenge_won',
            userId: w.userId,
            target,
            productTitle: c.name,
            detail: c.rewardTitle,
          });
        }
      }
    }
    if (!tell.length && !this.dirty) return;
    this.dirty = false;
    // Saved first: a crash can lose a push, never send one twice.
    await this.persist();
    for (const e of tell) await this.notify(e);
  }

  private dirty = false;

  /** Name the winners, once. */
  private settle(c: ChallengeRecord): WinnerRecord[] {
    const reached = Object.keys(this.db.participants[c.id] ?? {})
      .filter((id) => !this.options.suspended(id))
      .flatMap((userId) => {
        const { reachedAt, percent } = this.standing(c, userId);
        return percent >= 100 && reachedAt !== null ? [{ userId, reachedAt }] : [];
      })
      .sort((a, b) => a.reachedAt - b.reachedAt || a.userId.localeCompare(b.userId));
    const winners = reached
      .slice(0, c.winnerLimit ?? reached.length)
      .map((w, i) => ({ ...w, place: i + 1 }));
    this.db.winners[c.id] = winners;
    this.dirty = true;
    if (c.rewardType === 'hoodie') {
      for (const w of winners) {
        const id = `rwd_${c.id}_${w.userId}`;
        this.db.rewards[id] ??= {
          id,
          userId: w.userId,
          challengeId: c.id,
          wonAt: c.endsAt,
          status: 'to_claim',
          size: null,
          address: null,
          trackingNote: null,
          at: {},
          version: 1,
        };
      }
    }
    return winners;
  }

  /** The fixtures, relative to when the mock started. Past ones settle without telling anyone. */
  private async seed() {
    this.db.seeded = true;
    const start = this.options.earner.startedAt();
    for (const { joined, ...c } of fixtureChallenges(start)) {
      this.db.challenges[c.id] = c;
      this.db.participants[c.id] = Object.fromEntries(
        joined.map((id) => [
          id,
          {
            joinedAt: c.startsAt,
            told: MILESTONES.filter((m) => this.standing(c, id).percent >= m),
            toldStart: c.startsAt <= start,
          },
        ]),
      );
      if (c.endsAt <= start) this.settle(c);
    }
    for (const f of FIXTURE_CLAIMS) {
      const r = this.db.rewards[`rwd_${f.challengeId}_${f.userId}`];
      if (!r) continue;
      Object.assign(r, { status: f.status, size: f.size, trackingNote: f.trackingNote });
      r.address = f.address;
      const upTo = CLAIM_STEPS.findIndex((s) => s.key === f.status);
      CLAIM_STEPS.slice(0, upTo + 1).forEach((s, i) => {
        r.at[s.key] = r.wonAt + (i + 1) * 2 * 86_400_000;
      });
    }
    await this.persist();
  }

  // ── Seller endpoints ──────────────────────────────────────────────────────

  private async start(authorization: string | undefined) {
    if (!this.on()) return { error: off() };
    const found = await this.seller(authorization, NOT_SELLER);
    if (found.error) return found;
    await this.tick();
    return found;
  }

  private visible(id: string) {
    const c = this.db.challenges[id];
    return c?.published ? c : null;
  }

  /** GET /v1/challenges */
  async list(
    authorization: string | undefined,
    status: string | null,
  ): Promise<MockResult<ChallengeSummary[]>> {
    const { user, error } = await this.start(authorization);
    if (error) return error;
    if (status && !['upcoming', 'active', 'ended'].includes(status)) {
      return err(400, 'VALIDATION_ERROR', 'Unknown status.');
    }
    const all = Object.values(this.db.challenges)
      .filter((c) => c.published && (!status || this.statusOf(c) === status))
      .sort((a, b) => (this.statusOf(a) === 'ended' ? b.endsAt - a.endsAt : a.endsAt - b.endsAt));
    return ok(all.map((c) => this.summary(c, user.id)));
  }

  /** GET /v1/challenges/{id} */
  async get(authorization: string | undefined, id: string): Promise<MockResult<Challenge>> {
    const { user, error } = await this.start(authorization);
    if (error) return error;
    const c = this.visible(id);
    return c ? ok(await this.detail(c, user.id)) : missing();
  }

  /** POST /v1/challenges/{id}/join */
  async join(authorization: string | undefined, id: string): Promise<MockResult<Challenge>> {
    const { user, error } = await this.start(authorization);
    if (error) return error;
    const c = this.visible(id);
    if (!c) return missing();
    if (this.statusOf(c) === 'ended') {
      return err(409, 'CHALLENGE_ENDED', 'This challenge has ended.');
    }
    if (this.db.participants[c.id]?.[user.id]) {
      return err(409, 'ALREADY_JOINED', 'You’re already in this challenge.');
    }
    const reason = await this.whyNot(c, user.id);
    if (reason) return err(403, 'NOT_ELIGIBLE', reason);
    // Already past a milestone when joining: they can see it, so it isn't news.
    const { percent } = this.standing(c, user.id);
    (this.db.participants[c.id] ??= {})[user.id] = {
      joinedAt: this.now(),
      told: MILESTONES.filter((m) => percent >= m),
      toldStart: this.statusOf(c) === 'active',
    };
    await this.persist();
    return ok(await this.detail(c, user.id));
  }

  /** GET /v1/challenges/{id}/results */
  async results(
    authorization: string | undefined,
    id: string,
  ): Promise<MockResult<{ note: string; winners: ChallengeWinner[] }>> {
    const { user, error } = await this.start(authorization);
    if (error) return error;
    const c = this.visible(id);
    if (!c) return missing();
    const winners = this.db.winners[c.id];
    if (!winners) return err(409, 'INVALID_STATE', 'Winners are confirmed when it ends.');
    const out: ChallengeWinner[] = [];
    for (const w of winners) {
      const store = await this.options.stores.findStoreRecordByOwner(w.userId);
      const isMe = w.userId === user.id;
      if (!store || (!isMe && (await this.options.leaderboards.hiddenByChoice(w.userId)))) continue;
      const summary = this.options.stores.storeSummary(store);
      out.push({ place: out.length + 1, store: summary, level: summary.earnerLevel ?? null, isMe });
    }
    return ok({
      note: winners.length
        ? 'In the order they reached the goal. Sellers who hide from leaderboards aren’t shown.'
        : 'Nobody reached the goal this time.',
      winners: out,
    });
  }

  // ── Rewards ───────────────────────────────────────────────────────────────

  private rewardView(r: RewardRecord): MyReward {
    const c = this.db.challenges[r.challengeId]!;
    return {
      id: r.id,
      challengeId: r.challengeId,
      challengeName: c.name,
      title: c.rewardTitle,
      status: r.status,
      statusLine: STATUS_LINE[r.status],
      sizes: HOODIE_SIZES.map((size) => ({ size, inStock: this.db.stock[size] > 0 })),
      size: r.size,
      address: r.address,
      steps: this.stepsOf(r),
      trackingNote: r.trackingNote,
      wonAt: iso(r.wonAt),
    };
  }

  stepsOf(r: RewardRecord) {
    return CLAIM_STEPS.map((s) => ({ ...s, at: r.at[s.key] ? iso(r.at[s.key]!) : null }));
  }

  private async rewardUser(authorization: string | undefined) {
    if (!this.rewardsOn()) {
      return { error: featureOff('Rewards aren’t available yet.') };
    }
    const found = await this.seller(authorization, 'Rewards are for sellers.');
    if (found.error) return found;
    await this.tick();
    return found;
  }

  /** GET /v1/me/rewards */
  async rewards(authorization: string | undefined): Promise<MockResult<MyReward[]>> {
    const { user, error } = await this.rewardUser(authorization);
    if (error) return error;
    return ok(
      Object.values(this.db.rewards)
        .filter((r) => r.userId === user.id)
        .sort((a, b) => b.wonAt - a.wonAt)
        .map((r) => this.rewardView(r)),
    );
  }

  /** GET /v1/me/rewards/{id} */
  async reward(authorization: string | undefined, id: string): Promise<MockResult<MyReward>> {
    const { user, error } = await this.rewardUser(authorization);
    if (error) return error;
    const r = this.db.rewards[id];
    return r?.userId === user.id ? ok(this.rewardView(r)) : noReward();
  }

  /** POST /v1/me/rewards/{id}/claim */
  async claim(
    authorization: string | undefined,
    id: string,
    body: Partial<RewardClaimRequest> | undefined,
  ): Promise<MockResult<MyReward>> {
    const { user, error } = await this.rewardUser(authorization);
    if (error) return error;
    const r = this.db.rewards[id];
    if (!r || r.userId !== user.id) return noReward();
    const size = body?.size;
    if (!size || !HOODIE_SIZES.includes(size)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a size.');
    }
    const address = body.addressId ? await this.options.addressOf(user.id, body.addressId) : null;
    // From here to the save nothing waits, so two taps can't both take a hoodie.
    if (r.status !== 'to_claim') {
      return err(409, 'REWARD_ALREADY_CLAIMED', 'You’ve already claimed this reward.');
    }
    if (!address) return err(400, 'ADDRESS_REQUIRED', 'Choose where we should send it.');
    if (this.db.stock[size] < 1) {
      return err(409, 'REWARD_OUT_OF_STOCK', `Size ${size} has run out. Choose another size.`);
    }
    this.db.stock[size] -= 1;
    r.status = 'claimed';
    r.at.claimed = this.now();
    r.size = size;
    r.address = { ...address };
    r.version += 1;
    await this.persist();
    return ok(this.rewardView(r));
  }

  // ── Admin (the caller checks the role, reason and version, and audits) ────

  async adminReady() {
    await this.ensureLoaded();
    if (!this.db.seeded) {
      await this.options.earner.refresh();
      await this.seed();
    }
    await this.tick();
  }

  all() {
    return Object.values(this.db.challenges).sort((a, b) => b.startsAt - a.startsAt);
  }
  find(id: string) {
    return this.db.challenges[id] ?? null;
  }
  winnersOf(id: string) {
    return this.db.winners[id] ?? [];
  }
  participantIds(id: string) {
    return Object.keys(this.db.participants[id] ?? {});
  }
  reachedCount(c: ChallengeRecord) {
    return this.participantIds(c.id).filter((u) => this.standing(c, u).percent >= 100).length;
  }
  rewardFor(challengeId: string, userId: string) {
    return this.db.rewards[`rwd_${challengeId}_${userId}`] ?? null;
  }

  async saveDraft(
    id: string | null,
    fields: Omit<ChallengeRecord, 'id' | 'published' | 'endedEarly' | 'version'>,
  ) {
    const old = id ? this.db.challenges[id]! : null;
    const c: ChallengeRecord = {
      ...fields,
      id: old?.id ?? `chl_${(this.db.seq++).toString(36)}${this.now().toString(36)}`,
      published: false,
      endedEarly: false,
      version: (old?.version ?? 0) + 1,
    };
    this.db.challenges[c.id] = c;
    await this.persist();
    return c;
  }

  async publish(c: ChallengeRecord) {
    c.published = true;
    c.version += 1;
    await this.persist();
  }

  async end(c: ChallengeRecord) {
    c.endsAt = this.now();
    c.endedEarly = true;
    c.version += 1;
    await this.persist();
    await this.tick();
  }

  claims() {
    return Object.values(this.db.rewards).sort((a, b) => b.wonAt - a.wonAt);
  }
  findClaim(id: string) {
    return this.db.rewards[id] ?? null;
  }

  async moveClaim(r: RewardRecord, status: RewardClaimStatus, trackingNote?: string) {
    r.status = status;
    r.at[status] = this.now();
    if (trackingNote) r.trackingNote = trackingNote;
    r.version += 1;
    await this.persist();
    if (status === 'shipped') {
      await this.notify({
        event: 'reward_shipped',
        userId: r.userId,
        target: { type: 'reward', id: r.id },
        productTitle: this.db.challenges[r.challengeId]!.rewardTitle,
        detail: r.trackingNote ?? undefined,
      });
    }
  }

  /** Dev settings: end every running challenge this person joined. */
  async devEndMine(userId: string) {
    await this.adminReady();
    for (const c of this.all()) {
      if (c.published && this.statusOf(c) === 'active' && this.db.participants[c.id]?.[userId]) {
        await this.end(c);
      }
    }
  }

  /** Dev settings: the admin queue's next step for this person's latest claimed reward. */
  async devMoveReward(userId: string) {
    await this.adminReady();
    const r = this.claims().find(
      (x) => x.userId === userId && x.status !== 'to_claim' && x.status !== 'delivered',
    );
    if (!r) throw new Error('No claimed reward to move');
    const next = CLAIM_STEPS[CLAIM_STEPS.findIndex((s) => s.key === r.status) + 1]!.key;
    await this.moveClaim(r, next, next === 'shipped' ? 'GIG Logistics, GIG-004821' : undefined);
  }

  stock() {
    return {
      items: HOODIE_SIZES.map((size) => ({ size, stock: this.db.stock[size] })),
      version: this.db.stockVersion,
    };
  }

  async setStock(items: { size: HoodieSize; stock: number }[]) {
    for (const i of items) this.db.stock[i.size] = i.stock;
    this.db.stockVersion += 1;
    await this.persist();
  }
}
