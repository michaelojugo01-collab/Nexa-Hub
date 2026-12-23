import type {
  LeaderboardEntry,
  LeaderboardHub,
  LeaderboardPage,
  LeaderboardPrivacy,
  LeaderboardPrivacyUpdate,
  MyRank,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import { categories } from '../fixtures';
import type { StoreRecord } from '../fixtures/stores';
import { monthKey, monthRange, monthView, recentMonths } from './months';
import { err, GrowthServer, money, ok } from './shared';
import { featureOff } from '../feature-off';

/**
 * R12 Part B leaderboards (M2; all proposed).
 *
 * - Ranked by completed sales in a Lagos calendar month, by the same rules as levels: no
 *   linked accounts, no refunded orders, never airdrops.
 * - A month that has closed is kept as a snapshot, so later refunds don't rewrite it.
 * - Privacy is applied when a page is made, never by the app: a hidden amount is not sent (not
 *   even to say it is hidden), and someone who opted out leaves no gap in the ranks. It works
 *   on past months too.
 */

/** This month and three before it. */
export const LEADERBOARD_MONTHS = 4;

type Row = { sellerId: string; amountKobo: number; lastAt: number };
type Privacy = { hideEarnings: boolean; hideFromLeaderboards: boolean };
type Exclusion = {
  userId: string;
  reason: string;
  by: { id: string; name: string; role: 'support' | 'finance' | 'moderator' | 'super_admin' };
  at: number;
  version: number;
};

type Db = {
  snapshots: Record<string, Row[]>;
  privacy: Record<string, Privacy>;
  exclusions: Record<string, Exclusion>;
};

const DEFAULT_PRIVACY: Privacy = { hideEarnings: true, hideFromLeaderboards: false };
/** Fixture sellers with other choices, so a board shows both kinds of line. */
const FIXTURE_PRIVACY: Record<string, Privacy> = {
  usr_kola: { hideEarnings: false, hideFromLeaderboards: false },
  usr_zainab: { hideEarnings: false, hideFromLeaderboards: false },
  usr_emeka: { hideEarnings: true, hideFromLeaderboards: true },
};

const ordinal = (n: number) => {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
};
const off = () => featureOff('Leaderboards aren’t available yet.');

export class MockLeaderboardServer extends GrowthServer<Db> {
  protected fresh(): Db {
    return { snapshots: {}, privacy: { ...FIXTURE_PRIVACY }, exclusions: {} };
  }

  on() {
    return this.options.flagOn('earnerLeaderboards');
  }

  private rowsOf(month: string): Row[] {
    const { start, end } = monthRange(month);
    const rows: Row[] = [];
    for (const sellerId of this.options.earner.sellerIds()) {
      const mine = this.options.earner
        .ordersOf(sellerId)
        .filter((o) => o.state === 'counted' && o.completedAt >= start && o.completedAt < end);
      if (!mine.length) continue;
      rows.push({
        sellerId,
        amountKobo: mine.reduce((t, o) => t + o.amountKobo, 0),
        lastAt: Math.max(...mine.map((o) => o.completedAt)),
      });
    }
    return rows.sort(
      (a, b) =>
        b.amountKobo - a.amountKobo || a.lastAt - b.lastAt || a.sellerId.localeCompare(b.sellerId),
    );
  }

  /** Close every finished month once (the real server does this just after midnight). */
  async tick() {
    if (!this.on()) return;
    await this.ensureLoaded();
    const missing = recentMonths(this.now(), LEADERBOARD_MONTHS)
      .slice(1)
      .filter((m) => !this.db.snapshots[m]);
    if (!missing.length) return;
    await this.options.earner.refresh();
    for (const m of missing) this.db.snapshots[m] = this.rowsOf(m);
    await this.persist();
  }

  private privacyOf(userId: string): Privacy {
    return this.db.privacy[userId] ?? DEFAULT_PRIVACY;
  }

  private entry(store: StoreRecord, rank: number, amountKobo: number, isMe: boolean) {
    const summary = this.options.stores.storeSummary(store);
    return {
      rank,
      store: summary,
      level: summary.earnerLevel ?? null,
      amount: this.privacyOf(store.ownerId).hideEarnings ? null : money(amountKobo),
      isMe,
    } satisfies LeaderboardEntry;
  }

  private barred(userId: string) {
    return !!this.db.exclusions[userId] || this.options.suspended(userId);
  }

  /** The public board: everyone allowed on it, in order, with ranks that close up. */
  private async board(month: string, category: string | null, viewerId: string | null) {
    await this.tick();
    await this.options.earner.refresh();
    const stores = new Map(
      (await this.options.stores.allStoreRecords()).map((s) => [s.ownerId, s]),
    );
    const raw = month === monthKey(this.now()) ? this.rowsOf(month) : this.db.snapshots[month];
    const entries: LeaderboardEntry[] = [];
    for (const r of raw ?? []) {
      const store = stores.get(r.sellerId);
      if (!store || store.visibility !== 'public') continue;
      if (this.barred(r.sellerId) || this.privacyOf(r.sellerId).hideFromLeaderboards) continue;
      if (category && store.category?.slug !== category) continue;
      entries.push(this.entry(store, entries.length + 1, r.amountKobo, r.sellerId === viewerId));
    }
    return { entries, raw: raw ?? [], stores };
  }

  /** GET /v1/leaderboards */
  async hub(): Promise<MockResult<LeaderboardHub>> {
    const now = this.now();
    return ok({
      tabs: this.on()
        ? [
            { key: 'earners' as const, label: 'Top earners' },
            // R14 (D18): the campaigns mock serves it.
            ...(this.options.flagOn('campaigns')
              ? [{ key: 'clippers' as const, label: 'Top clippers' }]
              : []),
          ]
        : [],
      months: recentMonths(now, LEADERBOARD_MONTHS).map((m) => monthView(m, now)),
      categories,
    });
  }

  /** GET /v1/leaderboards/earners (the handler pages `entries`) */
  async earners(
    authorization: string | undefined,
    query: Map<string, string>,
  ): Promise<
    MockResult<{ head: Omit<LeaderboardPage, 'data' | 'nextCursor'>; entries: LeaderboardEntry[] }>
  > {
    if (!this.on()) return off();
    await this.ensureLoaded();
    const now = this.now();
    const month = query.get('month') ?? monthKey(now);
    if (!recentMonths(now, LEADERBOARD_MONTHS).includes(month)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a month from the list.');
    }
    const category = query.get('category') ?? null;
    if (category && !categories.some((c) => c.slug === category)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a category from the list.');
    }
    const viewer = authorization ? await this.options.auth.resolveUser(authorization) : null;
    if (viewer?.error) return viewer.error;
    const me = viewer?.user ?? null;
    const { entries, raw, stores } = await this.board(month, category, me?.id ?? null);
    const view = monthView(month, now);
    return ok({
      head: {
        month: view,
        final: !view.current,
        note: view.current
          ? 'Ranked by completed sales. Positions can still change this month.'
          : 'Final results for the month.',
        me:
          me?.roles.includes('seller') === true
            ? this.myRank(me.id, entries, raw, category, stores.get(me.id) ?? null)
            : null,
      },
      entries,
    });
  }

  private myRank(
    userId: string,
    entries: LeaderboardEntry[],
    raw: Row[],
    category: string | null,
    store: StoreRecord | null,
  ): MyRank {
    const amountKobo = raw.find((r) => r.sellerId === userId)?.amountKobo ?? 0;
    const amount = amountKobo ? money(amountKobo) : null;
    const { hideEarnings, hideFromLeaderboards } = this.privacyOf(userId);
    const base = { amount, amountPublic: !hideEarnings && !hideFromLeaderboards };
    const mine = entries.find((e) => e.isMe);
    if (mine)
      return { ...base, state: 'ranked', rank: mine.rank, label: `You’re ${ordinal(mine.rank)}` };
    if (hideFromLeaderboards) {
      return { ...base, state: 'opted_out', rank: null, label: 'You’re hidden from leaderboards' };
    }
    return {
      ...base,
      amountPublic: false,
      state: 'unranked',
      rank: null,
      label:
        category && store?.category?.slug !== category
          ? 'Your store is in another category'
          : amountKobo
            ? 'You’re not on this leaderboard'
            : 'No completed sales in this month yet',
    };
  }

  private async privacyView(userId: string): Promise<LeaderboardPrivacy> {
    const { entries, raw, stores } = await this.board(monthKey(this.now()), null, userId);
    const p = this.privacyOf(userId);
    const store = stores.get(userId);
    // Without sales yet, the preview still shows how a line would look.
    const amountKobo = raw.find((r) => r.sellerId === userId)?.amountKobo ?? 0;
    const preview = p.hideFromLeaderboards
      ? null
      : (entries.find((e) => e.isMe) ??
        (store ? this.entry(store, entries.length + 1, amountKobo, true) : null));
    return {
      ...p,
      preview,
      previewNote: p.hideFromLeaderboards
        ? 'Nobody sees you on any leaderboard, past months included.'
        : p.hideEarnings
          ? 'People see your rank, name and level. Never your sales.'
          : 'People also see your completed sales for the month.',
    };
  }

  /** GET /v1/me/leaderboard-privacy */
  async getPrivacy(authorization: string | undefined): Promise<MockResult<LeaderboardPrivacy>> {
    if (!this.on()) return off();
    const { user, error } = await this.seller(authorization, 'Leaderboards are for sellers.');
    if (error) return error;
    return ok(await this.privacyView(user.id));
  }

  /** PUT /v1/me/leaderboard-privacy */
  async setPrivacy(
    authorization: string | undefined,
    body: LeaderboardPrivacyUpdate | undefined,
  ): Promise<MockResult<LeaderboardPrivacy>> {
    if (!this.on()) return off();
    const { user, error } = await this.seller(authorization, 'Leaderboards are for sellers.');
    if (error) return error;
    const next = { ...this.privacyOf(user.id) };
    for (const k of ['hideEarnings', 'hideFromLeaderboards'] as const) {
      const v = body?.[k];
      if (v === undefined) continue;
      if (typeof v !== 'boolean') return err(400, 'VALIDATION_ERROR', `${k} must be on or off.`);
      next[k] = v;
    }
    this.db.privacy[user.id] = next;
    await this.persist();
    return ok(await this.privacyView(user.id));
  }

  /** Challenge results show winners by name, so the same choice applies there. */
  async hiddenByChoice(userId: string) {
    await this.ensureLoaded();
    return this.barred(userId) || this.privacyOf(userId).hideFromLeaderboards;
  }

  /** The seller's own "don't show me" choice. One choice for every leaderboard, R10's included. */
  async hiddenSellers(): Promise<Set<string>> {
    await this.ensureLoaded();
    return new Set(
      Object.keys(this.db.privacy).filter((id) => this.privacyOf(id).hideFromLeaderboards),
    );
  }

  async setHidden(userId: string, hidden: boolean) {
    await this.ensureLoaded();
    this.db.privacy[userId] = { ...this.privacyOf(userId), hideFromLeaderboards: hidden };
    await this.persist();
  }

  // ── Admin (the caller checks the role and reason, and audits) ─────────────

  async exclusions() {
    await this.ensureLoaded();
    return Object.values(this.db.exclusions).sort((a, b) => b.at - a.at);
  }

  async exclude(userId: string, reason: string, by: Exclusion['by']) {
    await this.ensureLoaded();
    const record = { userId, reason, by, at: this.now(), version: 1 };
    this.db.exclusions[userId] = record;
    await this.persist();
    return record;
  }

  async include(userId: string) {
    delete this.db.exclusions[userId];
    await this.persist();
  }
}
