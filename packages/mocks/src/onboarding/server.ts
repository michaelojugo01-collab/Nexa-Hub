import type {
  AnnouncementPage,
  ChecklistItemId,
  Explainers,
  Onboarding,
  OnboardingIntent,
  OnboardingUpdate,
  ProductIdeaPage,
  SellerChecklist,
  WelcomeItemId,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { fixtureUsers } from '../fixtures';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import type { MockComplianceServer } from '../compliance/server';
import { payoutLimitFor, type MockEarningsServer } from '../earnings/server';
import type { MockNotificationServer } from '../notifications/server';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import type { MockReferralServer } from '../referrals/server';
import type { MockTipServer } from '../tips/server';
import type { MockBundleServer } from '../bundles/server';
import { ANNOUNCEMENTS, explainers } from './explainers';
import { productIdeas, shareTips } from './ideas';

/**
 * Onboarding (PROPOSED): what a new user told us (intent, student, referral code, first
 * answers) and what they have dismissed or seen, kept on the server so nothing repeats on a
 * new phone. The Home Welcome card's items complete from what this server sees (a search, a
 * follow, a product opened from Home or Discover), never from the app ticking them.
 */

const INTENTS: OnboardingIntent[] = ['buy', 'sell', 'both'];
const WELCOME_ITEMS: WelcomeItemId[] = ['search', 'follow_store', 'open_product'];
/** Product views from these sources count as "Open a product from Home". */
const WELCOME_SOURCES = new Set(['home', 'discover']);
type CoreChecklistItemId = Exclude<
  ChecklistItemId,
  | 'tips'
  | 'pay_what_you_want'
  | 'bundles'
  | 'import_products'
  | 'membership_tier'
  | 'first_campaign'
  | 'first_event'
  | 'student_verify'
  | 'first_service'
>;
const CHECKLIST_ITEMS: CoreChecklistItemId[] = [
  'account',
  'store',
  'product',
  'share',
  'bank',
  'alerts',
  'verify',
  'first_sale',
];
const REFERRAL_CODE = /^[A-Za-z0-9]{4,20}$/;
const ID = /^[a-z]+:[a-z0-9-]{1,72}$/;

type UserState = {
  intent: OnboardingIntent | null;
  student: boolean;
  referralCode: string | null;
  answers: { firstProductType: string | null; category: string | null };
  searched: boolean;
  openedProduct: boolean;
  /** A share was recorded (POST /v1/events share_tapped). */
  shared?: boolean;
  dismissed: string[];
  seen: string[];
  /** Onboarding nudges already sent (proposed lifecycle notifications). */
  nudges?: { draft: number; setup: boolean };
};

type Db = { users: Record<string, UserState> };

export type MockOnboardingServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  earnings: MockEarningsServer;
  notifications: MockNotificationServer;
  compliance: MockComplianceServer;
  /** R1: optional checklist items while their flags are on. */
  tips?: MockTipServer;
  bundles?: MockBundleServer;
  /** R2: has this store finished a product import? (optional checklist item) */
  importsDone?: (storeSlug: string) => Promise<boolean>;
  /** R3: has this creator a live membership tier? (optional checklist item) */
  membershipTierDone?: (storeSlug: string) => Promise<boolean>;
  /** R7: is this seller a verified student? (optional checklist item) */
  studentVerified?: (userId: string) => boolean;
  persistence: MockPersistence;
  /** R14: has this seller funded a campaign? (optional checklist item) */
  campaignFunded?: (userId: string) => Promise<boolean>;
  /** R15: has this seller published an event? (optional checklist item) */
  eventHosted?: (userId: string) => Promise<boolean>;
  /** Release-module flags (R1): explainers and optional checklist items follow them. */
  flagOn?: (flag: string) => boolean;
};

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

const blank = (): UserState => ({
  intent: null,
  student: false,
  referralCode: null,
  answers: { firstProductType: null, category: null },
  searched: false,
  openedProduct: false,
  dismissed: [],
  seen: [],
});

export class MockOnboardingServer {
  private db: Db = this.fresh();
  private loaded: Promise<void> | null = null;

  constructor(private readonly options: MockOnboardingServerOptions) {
    options.auth.onReset(() => this.reset());
  }

  private referrals: MockReferralServer | null = null;

  /** R8: the sign-up code attaches a referral (the referral server's rules). */
  setReferrals(referrals: MockReferralServer) {
    this.referrals = referrals;
  }

  private flagOn = (flag: string) => this.options.flagOn?.(flag) ?? false;

  /** The fixture people are past onboarding: no Welcome card, intent from their roles. */
  private fresh(): Db {
    const users: Db['users'] = {};
    for (const u of fixtureUsers) {
      users[u.id] = {
        ...blank(),
        intent: u.roles.includes('seller') ? 'both' : 'buy',
        // Past onboarding: no cards, no tips, no trust sheet (Help → Replay tips shows them).
        dismissed: [
          'card:welcome',
          'card:checklist',
          ...explainers().tips.map((t) => `tip:${t.id}`),
        ],
        seen: ['sheet:how-buying-works'],
      };
    }
    return { users };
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
      .catch(() => logger.warn('Mock onboarding state could not be saved'));
  }

  async reset() {
    this.db = this.fresh();
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  /**
   * Dev settings (Phase 5): this person's onboarding starts over, as if new: no intent, no
   * answers, every card, tip and sheet shows again, nudges can be sent again. Checklist ticks
   * stay: they come from real store, product and payout state.
   */
  async resetUser(userId: string) {
    await this.ensureLoaded();
    this.db.users[userId] = blank();
    await this.persist();
  }

  private stateOf(userId: string) {
    return (this.db.users[userId] ??= blank());
  }

  private async view(userId: string): Promise<Onboarding> {
    const s = this.stateOf(userId);
    const follows = await this.options.stores.followedStoreIds(userId);
    const done: Record<WelcomeItemId, boolean> = {
      search: s.searched,
      follow_store: follows.length > 0,
      open_product: s.openedProduct,
    };
    const items = WELCOME_ITEMS.map((id) => ({ id, done: done[id] }));
    const checklist = await this.checklist(userId, s);
    const show =
      (s.intent === 'buy' || s.intent === 'both') &&
      !s.dismissed.includes('card:welcome') &&
      // One card at a time: the seller checklist wins.
      !checklist?.show &&
      items.some((i) => !i.done);
    return {
      intent: s.intent,
      student: s.student,
      referralCode: s.referralCode,
      answers: { ...s.answers },
      welcome: { show, items },
      checklist,
      shareTips: [...shareTips],
      dismissed: [...s.dismissed],
      seen: [...s.seen],
    };
  }

  /**
   * The seller setup checklist, from server state only: sellers, and people who said they
   * want to sell. Hidden once dismissed or after the first paid payout; `complete` when every
   * item is done (the card shrinks).
   */
  private async checklist(userId: string, s: UserState): Promise<SellerChecklist | null> {
    const user = await this.options.auth.findUserById(userId);
    const seller = !!user?.roles.includes('seller');
    if (!seller && s.intent !== 'sell') return null;
    const o = this.options;
    const store = seller ? await o.stores.findStoreRecordByOwner(userId) : undefined;
    const facts = seller
      ? await o.earnings.setupFacts(userId)
      : { hasAccount: false, sales: 0, paidPayouts: 0 };
    // After the first payout the guide is finished for good: no card, no "Show setup guide".
    if (facts.paidPayouts > 0) return null;
    const tier = await o.compliance.tierOf(userId);
    const done: Record<CoreChecklistItemId, boolean> = {
      account: true,
      store: !!store,
      product: store ? (await o.products.liveCountOf(store.slug)) > 0 : false,
      share: !!s.shared,
      bank: facts.hasAccount,
      alerts: (await o.notifications.devicesOf(userId)).length > 0,
      verify: tier >= 1,
      first_sale: facts.sales > 0,
      invite: !!(await this.referrals?.hasReferred(userId)),
    };
    const limit = payoutLimitFor(tier);
    // R7-1: under 18, verifying their own identity unlocks nothing yet, so it isn't asked for.
    const minor = await o.earnings.isMinor(userId);
    const items: SellerChecklist['items'] = CHECKLIST_ITEMS.filter(
      (id) => !(minor && id === 'verify'),
    ).map((id) => ({
      id,
      done: done[id],
      limit:
        id === 'verify' && limit ? { amountKobo: limit.limitKobo, currency: 'NGN' as const } : null,
    }));
    // R1: optional items only while their flag is on; they never count towards progress.
    if (store) {
      if (this.flagOn('tips') && o.tips) {
        items.push({
          id: 'tips',
          done: await o.tips.stillOpen(store.slug),
          limit: null,
          optional: true,
        });
      }
      if (this.flagOn('payWhatYouWant')) {
        items.push({
          id: 'pay_what_you_want',
          done: await o.products.hasPwywIn(store.slug),
          limit: null,
          optional: true,
        });
      }
      if (this.flagOn('bundles') && o.bundles) {
        items.push({
          id: 'bundles',
          done: (await o.bundles.countFor(store.slug)) > 0,
          limit: null,
          optional: true,
        });
      }
      if (this.flagOn('imports') && o.importsDone) {
        items.push({
          id: 'import_products',
          done: await o.importsDone(store.slug),
          limit: null,
          optional: true,
        });
      }
      if (this.flagOn('memberships') && o.membershipTierDone) {
        items.push({
          id: 'membership_tier',
          done: await o.membershipTierDone(store.slug),
          limit: null,
          optional: true,
        });
      }
      if (this.flagOn('services')) {
        items.push({
          id: 'first_service',
          done: await o.products.hasServiceIn(store.slug),
          limit: null,
          optional: true,
        });
      }
      if (this.flagOn('studentMarketplace') && o.studentVerified) {
        items.push({
          id: 'student_verify',
          done: o.studentVerified(userId),
          limit: null,
          optional: true,
        });
      }
      if (this.flagOn('referrals') && this.referrals) {
        items.push({ id: 'invite', done: done.invite, limit: null, optional: true });
      }
    }
    if (this.flagOn('campaigns') && this.options.campaignFunded && store) {
      items.push({
        id: 'first_campaign',
        done: await this.options.campaignFunded(userId),
        limit: null,
        optional: true,
      });
    }
    if (this.flagOn('events') && this.options.eventHosted && store) {
      items.push({
        id: 'first_event',
        done: await this.options.eventHosted(userId),
        limit: null,
        optional: true,
      });
    }
    const required = items.filter((i) => !i.optional);
    const count = required.filter((i) => i.done).length;
    return {
      show: !s.dismissed.includes('card:checklist'),
      complete: count === required.length,
      progressPercent: Math.round((count / required.length) * 100),
      progressLabel: `${count} of ${required.length} done`,
      leftLabel:
        count === required.length
          ? null
          : `${required.length - count} ${required.length - count === 1 ? 'step' : 'steps'} left`,
      items,
    };
  }

  /** GET /v1/onboarding/product-ideas (by category, cursor-paginated). */
  async ideas(
    authorization: string | undefined,
    query: { category?: string; cursor?: string; limit?: string },
  ): Promise<MockResult<ProductIdeaPage>> {
    const { error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    const all = query.category
      ? productIdeas.filter((i) => i.categorySlug === query.category)
      : productIdeas;
    const start = Math.max(0, Number(query.cursor ?? 0) || 0);
    const limit = Math.min(50, Math.max(1, Number(query.limit ?? 20) || 20));
    const data = all.slice(start, start + limit);
    const next = start + limit < all.length ? String(start + limit) : null;
    return ok({ data, nextCursor: next });
  }

  /** GET /v1/explainers (public): the teaching text with the server's numbers. */
  explainers(): MockResult<Explainers> {
    return ok(explainers(this.flagOn));
  }

  /** GET /v1/announcements (cursor-paginated). The app shows one only while its flag is on. */
  async announcements(
    authorization: string | undefined,
    query: { cursor?: string; limit?: string },
  ): Promise<MockResult<AnnouncementPage>> {
    const { error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    const start = Math.max(0, Number(query.cursor ?? 0) || 0);
    const limit = Math.min(50, Math.max(1, Number(query.limit ?? 20) || 20));
    const data = ANNOUNCEMENTS.slice(start, start + limit);
    const next = start + limit < ANNOUNCEMENTS.length ? String(start + limit) : null;
    return ok({ data, nextCursor: next });
  }

  /**
   * Onboarding nudges (proposed lifecycle notifications, mocked). The real worker runs on a
   * schedule: `draft_waiting` on day 1 and day 3 after a draft is left (then stops) and
   * `setup_left` on day 2 for a seller with no store. The mock ignores the days and runs when
   * Dev settings asks; the notification server applies the person's opt-outs (category
   * "updates", never SMS).
   */
  async runNudges(): Promise<{ sent: number }> {
    await this.ensureLoaded();
    const o = this.options;
    let sent = 0;
    const fixtures = new Set(fixtureUsers.map((u) => u.id));
    for (const user of await o.auth.allUsers()) {
      // The fixture people are long past onboarding (the real worker goes by days).
      if (!user.roles.includes('seller') || fixtures.has(user.id)) continue;
      const userId = user.id;
      const s = this.stateOf(userId);
      const n = (s.nudges ??= { draft: 0, setup: false });
      const store = await o.stores.findStoreRecordByOwner(userId);
      if (!store) {
        if (n.setup) continue;
        n.setup = true;
        await o.notifications.publish({
          event: 'setup_left',
          userId,
          target: { type: 'setup', id: null },
          detail: '2',
        });
        sent++;
        continue;
      }
      if (n.draft >= 2 || (await o.products.liveCountOf(store.slug)) > 0) continue;
      const [draft] = await o.products.draftsOf(store.slug);
      if (!draft) continue;
      n.draft++;
      await o.notifications.publish({
        event: 'draft_waiting',
        userId,
        target: { type: 'setup', id: draft.id },
        productTitle: draft.title || undefined,
        count: n.draft,
      });
      sent++;
    }
    await this.persist();
    return { sent };
  }

  async get(authorization: string | undefined): Promise<MockResult<Onboarding>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    return ok(await this.view(user.id));
  }

  async update(
    authorization: string | undefined,
    body: OnboardingUpdate,
  ): Promise<MockResult<Onboarding>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    const b = body ?? {};
    if (b.intent !== undefined && !INTENTS.includes(b.intent)) {
      return err(400, 'VALIDATION_ERROR', 'Choose buy, sell or both.');
    }
    if (b.student !== undefined && typeof b.student !== 'boolean') {
      return err(400, 'VALIDATION_ERROR', 'student is true or false.');
    }
    const lists = [b.dismiss, b.see, b.restore].filter((l) => l !== undefined);
    if (lists.some((l) => !Array.isArray(l) || l.length > 20 || l.some((id) => !ID.test(id)))) {
      return err(400, 'VALIDATION_ERROR', 'Send ids like "tip:search-filters".');
    }
    let referral: string | null | undefined;
    if (b.referralCode !== undefined) {
      if (b.referralCode === null) referral = null;
      else {
        const code = String(b.referralCode).trim();
        if (!REFERRAL_CODE.test(code) || !(await this.isKnownCode(code))) {
          return err(
            400,
            'REFERRAL_CODE_INVALID',
            'We don’t recognise that code. Check it and try again.',
          );
        }
        referral = code.toUpperCase();
        // R8: the code attaches a referral (once, within 7 days). Self-referral and a closed
        // window come back with the referral server's code and words; the rest is kept.
        if (this.referrals && this.stateOf(user.id).referralCode !== referral) {
          const attached = await this.referrals.attachFor(user.id, {
            code: referral,
            source: b.referralSource ?? 'code_field',
            deviceId: this.options.auth.deviceOf(authorization),
          });
          const code409 = (attached.body as { code?: string } | null)?.code;
          if (attached.status !== 200 && code409 !== 'REFERRAL_ALREADY_SET') {
            return attached as MockResult<never>;
          }
        }
      }
    }
    const s = this.stateOf(user.id);
    if (b.intent !== undefined) s.intent = b.intent;
    if (b.student !== undefined) s.student = b.student;
    if (referral !== undefined) s.referralCode = referral;
    if (b.answers) {
      if (b.answers.firstProductType !== undefined)
        s.answers.firstProductType = b.answers.firstProductType;
      if (b.answers.category !== undefined) s.answers.category = b.answers.category;
    }
    for (const id of b.dismiss ?? []) if (!s.dismissed.includes(id)) s.dismissed.push(id);
    for (const id of b.see ?? []) if (!s.seen.includes(id)) s.seen.push(id);
    if (b.restore?.length) {
      s.dismissed = s.dismissed.filter((id) => !b.restore!.includes(id));
      s.seen = s.seen.filter((id) => !b.restore!.includes(id));
    }
    await this.persist();
    return ok(await this.view(user.id));
  }

  /** Mock rule: a referral code is a person's code, username or a store's link name. */
  private async isKnownCode(code: string) {
    if (this.referrals && (await this.referrals.lookup(code)).status === 200) return true;
    const lower = code.toLowerCase();
    if (await this.options.auth.isUsernameTaken(lower)) return true;
    const stores = await this.options.stores.allStoreRecords();
    return stores.some((st) => st.slug === lower);
  }

  // ── What the server sees (other routes report it) ─────────────────────────

  /** GET /v1/search with a query. */
  async noteSearch(authorization: string | undefined, q: string | undefined) {
    if (!authorization || !q?.trim()) return;
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error || this.stateOf(user.id).searched) return;
    this.stateOf(user.id).searched = true;
    await this.persist();
  }

  /** POST /v1/events: a product opened from Home or Discover; a share. */
  async noteEvents(authorization: string | undefined, events: unknown) {
    if (!authorization || !Array.isArray(events)) return;
    const type = (e: unknown) => (e as { type?: string })?.type;
    const opened = events.some(
      (e) =>
        type(e) === 'product_view' &&
        WELCOME_SOURCES.has(String((e as { source?: string }).source)),
    );
    const shared = events.some((e) => type(e) === 'share_tapped');
    if (!opened && !shared) return;
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return;
    const s = this.stateOf(user.id);
    if ((!opened || s.openedProduct) && (!shared || s.shared)) return;
    if (opened) s.openedProduct = true;
    if (shared) s.shared = true;
    await this.persist();
  }
}
