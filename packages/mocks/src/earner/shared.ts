import type { MockAuthServer, MockResult } from '../auth/server';
import type { PublishedEvent } from '../notifications/server';
import type { MockPersistence } from '../persistence';
import type { MockStoreServer } from '../stores/server';
import type { MockEarnerServer } from './server';

export const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
export const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
export const money = (amountKobo: number) => ({ amountKobo, currency: 'NGN' as const });
export const naira = (kobo: number) =>
  `${kobo < 0 ? '-' : ''}₦${(Math.abs(kobo) / 100).toLocaleString('en-NG')}`;
export const iso = (ms: number) => new Date(ms).toISOString();
export const DAY = 86_400_000;

/** What the Part B servers (leaderboards, challenges, airdrops) share. */
export type GrowthOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  earner: MockEarnerServer;
  persistence: MockPersistence;
  flagOn: (flag: string) => boolean;
  /** Suspended sellers never rank, win or receive money. */
  suspended: (userId: string) => boolean;
};

/** Load once, save after changes, back to the fixtures on reset. */
export abstract class GrowthServer<Db extends object> {
  protected db: Db;
  private loaded: Promise<void> | null = null;
  protected notify: (e: PublishedEvent) => Promise<void> = async () => undefined;

  constructor(protected readonly options: GrowthOptions) {
    this.db = this.fresh();
    options.auth.onReset(async () => {
      this.db = this.fresh();
      this.loaded = Promise.resolve();
      await options.persistence.clear();
    });
  }

  protected abstract fresh(): Db;

  setNotifier(notify: (e: PublishedEvent) => Promise<void>) {
    this.notify = notify;
  }

  now() {
    return this.options.earner.now();
  }

  protected ensureLoaded() {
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

  protected async persist() {
    await this.options.persistence.save(JSON.stringify(this.db)).catch(() => undefined);
  }

  protected async seller(authorization: string | undefined, notSeller: string) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!user.roles.includes('seller')) return { error: err(403, 'NOT_SELLER', notSeller) };
    return { user };
  }
}
