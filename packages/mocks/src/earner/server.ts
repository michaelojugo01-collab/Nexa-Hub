import { siteUrl } from '@nexa/config/site';
import {
  EARNER_LEVELS,
  type EarnerCard,
  type EarnerCardFigure,
  type EarnerLevel,
  type EarnerLevelKey,
  type LevelEvent,
  type LevelEventPage,
  type LevelUp,
  type MyEarner,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { lagosMonthStart, type MockEarningsServer, type VolumeFact } from '../earnings/server';
import { mockLog as logger } from '../log';
import type { PublishedEvent } from '../notifications/server';
import type { MockPersistence } from '../persistence';
import type { MockStoreServer } from '../stores/server';
import { earnerFixtureFacts, FIXTURE_LINKS } from './fixtures';
import { levelDef, levelFor, levelsFor, publicLevel, rankOf } from './levels';
import { LinkedAccounts, type LinkSignal } from './linked-accounts';
import { featureOff } from '../feature-off';

/**
 * R12 Earner levels (M1; all proposed), acting like the real server.
 *
 * - Volume = what buyers paid for completed sales, tips and membership payments, without
 *   delivery. A sale completes when its hold ends or the buyer confirms. Refunded, reversed,
 *   bank-disputed and linked-account orders don't count; airdrops and adjustments never do.
 * - `sync` replays every completed order in time order. The first time a line is crossed it
 *   writes ONE `reached` event with a fixed key (seller + level). The key already being there
 *   is what makes retries, refund-and-re-cross and two sales at once harmless.
 * - That event is the only trigger: history, badge, notification and the full-screen moment
 *   all read it.
 * - Refunds lower the volume, never the level. Only a fraud reset does (admin, audited), and
 *   earning a level back writes `restored`: no second level-up.
 */

/** "Close to the next level" from this share of the way (not final). */
export const NEAR_PERCENT = 90;

type Evt = {
  id: string;
  kind: LevelEvent['kind'];
  level: EarnerLevelKey | null;
  at: number;
  /** The full-screen moment was shown (or never should be). */
  seen: boolean;
};

type SellerState = {
  events: Evt[];
  /** Orders a fraud review left out for good. */
  excluded: string[];
  resetAt: number | null;
  version: number;
};

type Db = {
  startedAt: number;
  sellers: Record<string, SellerState>;
  /** The flag as last seen. Lines crossed before it was turned on are recorded quietly. */
  wasOn: boolean;
  quietUntil: number;
  /** Dev settings: pretend accounts linked to a seller. */
  devLinks: Record<string, string>;
};

export type OrderState = 'counted' | 'refunded' | 'linked' | 'excluded';
export type CountedOrder = {
  orderId: string;
  buyerId: string | null;
  amountKobo: number;
  completedAt: number;
  undoneAt: number | null;
  state: OrderState;
  signals: LinkSignal[];
};

export type MockEarnerServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  earnings: MockEarningsServer;
  persistence: MockPersistence;
  flagOn?: (flag: string) => boolean;
  /** R5: the delivery fee inside an order's total. */
  deliveryFeeKoboOf?: (orderId: string) => Promise<number>;
  storeWhatsappOf?: (slug: string) => string | null;
  /** Dev: count one phone shared by several mock logins as linked (default: yes). */
  linkSharedDevices?: () => boolean;
};

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG')}`;
const iso = (ms: number) => new Date(ms).toISOString();
const off = () => featureOff('Earner levels aren’t available yet.');

const FIGURES: { key: EarnerCardFigure['key']; label: string; isMoney: boolean }[] = [
  { key: 'total_sales', label: 'Total sales', isMoney: true },
  { key: 'month_sales', label: 'Sales this month', isMoney: true },
  { key: 'sales_count', label: 'Completed sales', isMoney: false },
];

export class MockEarnerServer {
  private db: Db;
  private loaded: Promise<void> | null = null;
  private notify: (e: PublishedEvent) => Promise<void> = async () => undefined;
  readonly links: LinkedAccounts;

  /** The last replay, by seller, and what it was made from. */
  private orders = new Map<string, CountedOrder[]>();
  private syncedKey = '';
  private replayedKey = '';
  private replayAgainAt = 0;
  private nextAt = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: MockEarnerServerOptions) {
    const { auth, earnings, stores } = options;
    this.db = this.fresh();
    this.links = new LinkedAccounts({
      phones: async (id) => {
        const user = await auth.findUserById(id);
        const store = await stores.findStoreRecordByOwner(id);
        const whatsapp = store ? options.storeWhatsappOf?.(store.slug) : null;
        return [user?.phone, whatsapp].filter((p): p is string => !!p);
      },
      devices: (id) => auth.devicesOf(id),
      banks: async (id) => {
        const account = await earnings.adminPayoutAccount(id);
        return account ? [account.accountNumber] : [];
      },
      known: (a, b) =>
        [FIXTURE_LINKS, this.db.devLinks].some((l) => l[a] === b || l[b] === a)
          ? ['shared_device']
          : [],
      checkDevices: options.linkSharedDevices,
    });
    auth.onReset(() => this.reset());
  }

  setNotifier(notify: (e: PublishedEvent) => Promise<void>) {
    this.notify = notify;
  }

  now() {
    return this.options.earnings.now();
  }

  on() {
    return this.options.flagOn?.('earnerLevels') ?? false;
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  private fresh(): Db {
    return {
      startedAt: this.options.earnings.now(),
      sellers: {},
      wasOn: false,
      quietUntil: 0,
      devLinks: {},
    };
  }

  private ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...this.fresh(), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = this.fresh();
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock Earner levels could not be saved'));
  }

  async reset() {
    this.db = this.fresh();
    this.orders.clear();
    this.syncedKey = '';
    this.replayedKey = '';
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private stateOf(sellerId: string): SellerState {
    return (this.db.sellers[sellerId] ??= {
      events: [],
      excluded: [],
      resetAt: null,
      version: 1,
    });
  }

  // ── The one trigger ───────────────────────────────────────────────────────

  /**
   * Bring levels up to date. One run at a time (two sales arriving together queue up here),
   * and nothing to do when nothing changed. The real server does this when a sale completes.
   */
  tick(): Promise<void> {
    const run = this.queue.then(() => this.sync());
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async sync() {
    await this.ensureLoaded();
    const on = this.on();
    if (!on) {
      if (this.db.wasOn) {
        this.db.wasOn = false;
        this.syncedKey = '';
        await this.options.stores.setEarnerLevels(new Map());
        await this.persist();
      }
      return;
    }
    const { earnings } = this.options;
    const now = this.now();
    if (!this.db.wasOn) {
      this.db.wasOn = true;
      this.db.quietUntil = now;
      this.syncedKey = '';
    }
    const key = `${earnings.dataVersion}`;
    if (key === this.syncedKey && now < this.nextAt) return;

    await this.replay();
    const pushes: PublishedEvent[] = [];
    for (const [sellerId, orders] of this.orders) {
      const highest = this.recordCrossings(sellerId, orders);
      for (const level of highest) {
        pushes.push({
          event: 'level_up',
          userId: sellerId,
          target: { type: 'earner', id: null },
          detail: levelDef(level).name,
        });
      }
    }
    this.syncedKey = key;
    this.nextAt = await earnings.nextCompletionAt();
    await this.publishBadges();
    // Saved before anyone is told: a crash in between can lose a push, never double one.
    await this.persist();
    for (const p of pushes) await this.notify(p);
  }

  /** When this mock's pretend history begins (Part B's fixtures hang on it). */
  startedAt() {
    return this.db.startedAt;
  }

  /**
   * Part B: the completed orders, up to date. Works with the `earnerLevels` flag off, so
   * leaderboards and challenges don't depend on levels being switched on.
   */
  async refresh() {
    await this.ensureLoaded();
    const { earnings } = this.options;
    if (this.replayedKey === `${earnings.dataVersion}` && this.now() < this.replayAgainAt) return;
    await this.replay();
  }

  /** Every completed order per seller, with whether it counts and why not. */
  private async replay() {
    const replayed = `${this.options.earnings.dataVersion}`;
    const again = await this.options.earnings.nextCompletionAt();
    const facts: VolumeFact[] = [
      ...(await this.options.earnings.volumeFacts()),
      ...earnerFixtureFacts(this.db.startedAt),
    ];
    const signalCache = new Map<string, LinkSignal[]>();
    const orders = new Map<string, CountedOrder[]>();
    for (const f of facts) {
      if (f.completedAt === null) continue;
      if (f.undoneAt !== null && f.undoneAt <= f.completedAt) continue; // never completed
      const pair = `${f.sellerId}|${f.buyerId}`;
      let signals = signalCache.get(pair);
      if (!signals) {
        signals = f.buyerId ? await this.links.signals(f.sellerId, f.buyerId) : [];
        signalCache.set(pair, signals);
      }
      const excluded = this.db.sellers[f.sellerId]?.excluded.includes(f.orderId);
      const delivery = (await this.options.deliveryFeeKoboOf?.(f.orderId)) ?? 0;
      const list = orders.get(f.sellerId) ?? [];
      list.push({
        orderId: f.orderId,
        buyerId: f.buyerId,
        amountKobo: f.grossKobo - delivery,
        completedAt: f.completedAt,
        undoneAt: f.undoneAt,
        state: excluded
          ? 'excluded'
          : signals.length
            ? 'linked'
            : f.undoneAt !== null
              ? 'refunded'
              : 'counted',
        signals,
      });
      orders.set(f.sellerId, list);
    }
    this.orders = orders;
    this.replayedKey = replayed;
    this.replayAgainAt = again;
  }

  /**
   * Walk the volume through time and record each line the first time it is crossed. Returns
   * the levels to tell the seller about: the highest one per order, new since the flag came on.
   */
  private recordCrossings(sellerId: string, orders: CountedOrder[]): EarnerLevelKey[] {
    const state = this.stateOf(sellerId);
    const points = orders
      .filter((o) => o.state === 'counted' || o.state === 'refunded')
      .flatMap((o) => [
        { at: o.completedAt, delta: o.amountKobo },
        ...(o.undoneAt !== null ? [{ at: o.undoneAt, delta: -o.amountKobo }] : []),
      ])
      .sort((a, b) => a.at - b.at || b.delta - a.delta);
    const tell: EarnerLevelKey[] = [];
    let volume = 0;
    for (const p of points) {
      volume += p.delta;
      // After a fraud reset, only what happens later can raise the level again.
      if (p.delta <= 0 || (state.resetAt !== null && p.at <= state.resetAt)) continue;
      let highest: EarnerLevelKey | null = null;
      for (const l of levelsFor(volume)) {
        if (l.rank <= rankOf(this.currentLevel(sellerId))) continue;
        const id = `lvl_${sellerId}_${l.key}`;
        if (state.events.some((e) => e.id === id)) {
          state.events.push({
            id: `${id}_restored_${state.events.length}`,
            kind: 'restored',
            level: l.key,
            at: p.at,
            seen: true,
          });
        } else {
          state.events.push({ id, kind: 'reached', level: l.key, at: p.at, seen: false });
          highest = l.key;
        }
        state.version += 1;
      }
      if (highest && p.at > this.db.quietUntil) tell.push(highest);
    }
    return tell;
  }

  private async publishBadges() {
    const levels = new Map<string, EarnerLevel>();
    for (const sellerId of Object.keys(this.db.sellers)) {
      const level = this.currentLevel(sellerId);
      if (level) levels.set(sellerId, publicLevel(level));
    }
    await this.options.stores.setEarnerLevels(levels);
  }

  // ── Reads (also for the admin mock and Part B) ────────────────────────────

  currentLevel(sellerId: string): EarnerLevelKey | null {
    let level: EarnerLevelKey | null = null;
    for (const e of this.db.sellers[sellerId]?.events ?? []) level = e.level;
    return level;
  }

  volumeOf(sellerId: string) {
    let total = 0;
    for (const o of this.ordersOf(sellerId)) if (o.state === 'counted') total += o.amountKobo;
    return total;
  }

  ordersOf(sellerId: string): CountedOrder[] {
    return this.orders.get(sellerId) ?? [];
  }

  sellerIds() {
    return [...this.orders.keys()];
  }

  versionOf(sellerId: string) {
    return this.db.sellers[sellerId]?.version ?? 1;
  }

  eventsOf(sellerId: string): LevelEvent[] {
    return (this.db.sellers[sellerId]?.events ?? [])
      .map((e) => ({
        id: e.id,
        kind: e.kind,
        level: e.level ? publicLevel(e.level) : null,
        at: iso(e.at),
        label:
          e.kind === 'reset'
            ? e.level
              ? `Nexa reviewed your sales: your level is now ${levelDef(e.level).name}`
              : 'Nexa reviewed your sales: your level was removed'
            : `You ${e.kind === 'restored' ? 'earned back' : 'reached'} ${levelDef(e.level!).name}`,
      }))
      .reverse();
  }

  /** Admin only (the caller checks the role, reason and version, and audits). */
  async fraudReset(sellerId: string, excludeOrderIds: string[]) {
    await this.tick();
    const state = this.stateOf(sellerId);
    state.excluded = [...new Set([...state.excluded, ...excludeOrderIds])];
    await this.replay();
    const level = levelFor(this.volumeOf(sellerId));
    const at = this.now();
    // A moment that was still waiting belongs to the old level.
    for (const e of state.events) e.seen = true;
    state.events.push({
      id: `lvl_${sellerId}_reset_${state.events.length}`,
      kind: 'reset',
      level,
      at,
      seen: true,
    });
    state.resetAt = at;
    state.version += 1;
    await this.publishBadges();
    await this.persist();
  }

  // ── Endpoints ─────────────────────────────────────────────────────────────

  private async seller(authorization: string | undefined) {
    if (!this.on()) return { error: off() };
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!user.roles.includes('seller')) {
      return { error: err(403, 'NOT_SELLER', 'Earner levels are for sellers.') };
    }
    await this.tick();
    return { user };
  }

  private pending(sellerId: string): LevelUp | null {
    const waiting = (this.db.sellers[sellerId]?.events ?? []).filter(
      (e) => e.kind === 'reached' && !e.seen,
    );
    const top = waiting.sort((a, b) => rankOf(b.level) - rankOf(a.level))[0];
    if (!top?.level) return null;
    const def = levelDef(top.level);
    return {
      id: top.id,
      level: publicLevel(top.level),
      at: iso(top.at),
      headline: `You’re ${def.name}`,
      message:
        def.thresholdKobo === null
          ? 'Your first sale is complete. You’re an Earner now.'
          : `You passed ${naira(def.thresholdKobo)} in completed sales.`,
    };
  }

  private view(sellerId: string): MyEarner {
    const volume = this.volumeOf(sellerId);
    const level = this.currentLevel(sellerId);
    const next = EARNER_LEVELS.find((l) => l.rank === rankOf(level) + 1) ?? null;
    const threshold = next?.thresholdKobo ?? null;
    const progress = !next
      ? 100
      : threshold === null
        ? 0
        : Math.min(99, Math.max(0, Math.floor((volume / threshold) * 100)));
    return {
      level: level ? publicLevel(level) : null,
      volume: money(volume),
      next: next
        ? {
            level: publicLevel(next.key),
            threshold: threshold === null ? null : money(threshold),
            // Never ₦0: after a fraud reset the volume can already be past a line.
            remaining: threshold === null ? null : money(Math.max(1, threshold - volume)),
          }
        : null,
      progressPercent: progress,
      near: !!next && progress >= NEAR_PERCENT,
      steps: EARNER_LEVELS.map((l) => ({
        level: publicLevel(l.key),
        threshold: l.thresholdKobo === null ? null : money(l.thresholdKobo),
        thresholdLabel:
          l.thresholdKobo === null
            ? 'Your first completed sale'
            : `${naira(l.thresholdKobo)} in completed sales`,
        reached: l.rank <= rankOf(level),
      })),
      pendingLevelUp: this.pending(sellerId),
    };
  }

  /** GET /v1/me/earner */
  async getMine(authorization: string | undefined): Promise<MockResult<MyEarner>> {
    const { user, error } = await this.seller(authorization);
    if (error) return error;
    return ok(this.view(user.id));
  }

  /** GET /v1/me/earner/history */
  async history(authorization: string | undefined): Promise<MockResult<LevelEventPage['data']>> {
    const { user, error } = await this.seller(authorization);
    if (error) return error;
    return ok(this.eventsOf(user.id));
  }

  /** POST /v1/me/earner/level-ups/{id}/seen */
  async markSeen(authorization: string | undefined, id: string): Promise<MockResult<MyEarner>> {
    const { user, error } = await this.seller(authorization);
    if (error) return error;
    const events = this.stateOf(user.id).events;
    const event = events.find((e) => e.id === id && e.kind === 'reached');
    if (!event) return err(404, 'NOT_FOUND', 'We couldn’t find that level-up.');
    for (const e of events) if (rankOf(e.level) <= rankOf(event.level)) e.seen = true;
    await this.persist();
    return ok(this.view(user.id));
  }

  /** GET /v1/me/earner/card */
  async card(
    authorization: string | undefined,
    show: string | null,
  ): Promise<MockResult<EarnerCard>> {
    const { user, error } = await this.seller(authorization);
    if (error) return error;
    const asked = show ? show.split(',') : [];
    if (asked.some((k) => !FIGURES.some((f) => f.key === k))) {
      return err(400, 'VALIDATION_ERROR', 'Unknown figure.');
    }
    const level = this.currentLevel(user.id);
    const store = await this.options.stores.findStoreRecordByOwner(user.id);
    if (!level || !store) {
      return err(409, 'NOT_ELIGIBLE', 'Your Earner card is ready after your first completed sale.');
    }
    const counted = this.ordersOf(user.id).filter((o) => o.state === 'counted');
    const month = lagosMonthStart(this.now());
    const total = (list: CountedOrder[]) => list.reduce((t, o) => t + o.amountKobo, 0);
    const link = `${siteUrl}/${store.slug}`;
    return ok({
      name: user.displayName ?? user.username ?? store.name,
      storeName: store.name,
      level: publicLevel(level),
      link,
      linkLabel: link.replace('https://', ''),
      qrValue: `${link}?src=qr`,
      figures: FIGURES.map((f) => {
        const on = asked.includes(f.key);
        return {
          ...f,
          on,
          amount: !on
            ? null
            : f.key === 'total_sales'
              ? money(total(counted))
              : f.key === 'month_sales'
                ? money(total(counted.filter((o) => o.completedAt >= month)))
                : null,
          count: on && f.key === 'sales_count' ? counted.length : null,
        };
      }),
    });
  }

  // ── Dev settings (not API endpoints) ──────────────────────────────────────

  /** A completed sale of any size, from a stranger or from an account linked to the seller. */
  async devAddSale(sellerId: string, grossKobo: number, linked = false) {
    await this.ensureLoaded();
    const buyerId = linked ? `byr_linked_${sellerId}` : 'byr_dev';
    if (linked) this.db.devLinks[sellerId] = buyerId;
    const orderId = await this.options.earnings.addCompletedSale(sellerId, grossKobo, buyerId);
    await this.persist();
    await this.tick();
    return orderId;
  }

  /** After the shared-phone switch changes: look at every order again. */
  async devRecheck() {
    this.syncedKey = '';
    this.replayedKey = '';
    await this.refresh();
    await this.tick();
  }

  /** Refund the newest completed sale that still counts. */
  async devRefundLast(sellerId: string) {
    await this.tick();
    const last = this.ordersOf(sellerId)
      .filter((o) => o.state === 'counted')
      .sort((a, b) => b.completedAt - a.completedAt)[0];
    if (!last) return null;
    await this.options.earnings.recordRefund(last.orderId, 'refund');
    await this.tick();
    return last;
  }
}
