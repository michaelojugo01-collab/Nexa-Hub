import type {
  Onboarding,
  OnboardingIntent,
  OnboardingUpdate,
  WelcomeItemId,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { fixtureUsers } from '../fixtures';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import type { MockStoreServer } from '../stores/server';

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
const REFERRAL_CODE = /^[A-Za-z0-9]{4,20}$/;
const ID = /^[a-z]+:[a-z0-9-]{1,72}$/;

type UserState = {
  intent: OnboardingIntent | null;
  student: boolean;
  referralCode: string | null;
  answers: { firstProductType: string | null; category: string | null };
  searched: boolean;
  openedProduct: boolean;
  dismissed: string[];
  seen: string[];
};

type Db = { users: Record<string, UserState> };

export type MockOnboardingServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  persistence: MockPersistence;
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

  /** The fixture people are past onboarding: no Welcome card, intent from their roles. */
  private fresh(): Db {
    const users: Db['users'] = {};
    for (const u of fixtureUsers) {
      users[u.id] = {
        ...blank(),
        intent: u.roles.includes('seller') ? 'both' : 'buy',
        dismissed: ['card:welcome'],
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
    const show =
      (s.intent === 'buy' || s.intent === 'both') &&
      !s.dismissed.includes('card:welcome') &&
      items.some((i) => !i.done);
    return {
      intent: s.intent,
      student: s.student,
      referralCode: s.referralCode,
      answers: { ...s.answers },
      welcome: { show, items },
      dismissed: [...s.dismissed],
      seen: [...s.seen],
    };
  }

  async get(authorization: string | undefined): Promise<MockResult<Onboarding>> {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return error;
    return ok(await this.view(user.id));
  }

  async update(
    authorization: string | undefined,
    body: OnboardingUpdate & Record<string, unknown>,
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
    const lists = [b.dismiss, b.see].filter((l) => l !== undefined);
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
    await this.persist();
    return ok(await this.view(user.id));
  }

  /** Mock rule: a referral code is a person's username or a store's link name. */
  private async isKnownCode(code: string) {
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

  /** POST /v1/events: a product opened from Home or Discover. */
  async noteEvents(authorization: string | undefined, events: unknown) {
    if (!authorization || !Array.isArray(events)) return;
    const opened = events.some(
      (e) =>
        (e as { type?: string })?.type === 'product_view' &&
        WELCOME_SOURCES.has(String((e as { source?: string }).source)),
    );
    if (!opened) return;
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error || this.stateOf(user.id).openedProduct) return;
    this.stateOf(user.id).openedProduct = true;
    await this.persist();
  }
}
