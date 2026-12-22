import { MockAdminServer } from './admin/server';
import { MockAnalyticsServer } from './analytics/server';
import { MockAuthServer } from './auth/server';
import { MockChatServer } from './chat/server';
import { MockComplianceServer } from './compliance/server';
import { MockDisputeServer } from './disputes/server';
import { MockEarningsServer } from './earnings/server';
import type { CatalogueEntry } from '@nexa/api-contract';
import { MockLibraryServer, type MockLibraryServerOptions } from './library/server';
import { createMockFetch, type MockFetchOptions } from './mock-fetch';
import { MockNotificationServer } from './notifications/server';
import { MockOnboardingServer } from './onboarding/server';
import { R8_SEED_USERS } from './referrals/fixtures';
import { MockReferralServer } from './referrals/server';
import { MockOrderServer, type MockOrderServerOptions } from './orders/server';
import { memoryPersistence, type MockPersistence } from './persistence';
import type { MockProductServerOptions } from './products/server';
import { createSearchBackend } from './search/backend';

export type MockBackendOptions = {
  /** Where each server keeps its state (by name). Default: memory. */
  persistence?: (name: string) => MockPersistence;
  /** Session (auth) persistence; the app keeps it in secure storage. */
  authPersistence?: MockPersistence;
  storesPersistence?: MockPersistence;
  accessTokenTtlSec?: number;
  /** Generated F10 catalogue size (0 = only the hand-written fixtures). */
  catalogueSize?: number;
  products?: Omit<MockProductServerOptions, 'auth' | 'stores' | 'persistence' | 'catalogue'>;
  library?: Pick<MockLibraryServerOptions, 'signedUrlTtlSec' | 'stampMs'>;
  orders?: Pick<MockOrderServerOptions, 'transferConfirmMs' | 'paymentTtlMs'>;
  /** Release-module flags as the notification worker sees them. Default: the admin flags. */
  flagOn?: (flag: NonNullable<CatalogueEntry['flag']>) => boolean;
  environment?: 'mock' | 'staging' | 'production';
  /** Start fixture users' inboxes with their fixture history (the app; tests leave it off). */
  seedInbox?: boolean;
  /**
   * R8 demo history: Adaeze's referrals, two campus ambassadors (two more logins), fraud cases
   * and a leaderboard month (the app and the shared mock server; tests opt in).
   */
  seedReferrals?: boolean;
};

/**
 * Every pretend server, wired together exactly once. Used by the app (in-process mock), the
 * shared local mock server (`pnpm mock:server`, F12) and tests, so they all behave the same.
 */
export function createMockBackend(options: MockBackendOptions = {}) {
  const persist = options.persistence ?? (() => memoryPersistence());
  const auth = new MockAuthServer({
    persistence: options.authPersistence ?? persist('auth'),
    accessTokenTtlSec: options.accessTokenTtlSec ?? 900,
    extraUsers: options.seedReferrals ? R8_SEED_USERS : undefined,
  });
  const size = options.catalogueSize ?? 0;
  const { stores, products, search } = createSearchBackend({
    auth,
    catalogue: { products: size, stores: Math.round(size / 10) },
    storesPersistence: options.storesPersistence ?? persist('stores'),
    productsPersistence: persist('nexa-mock-products-v1.json'),
    products: options.products,
  });
  const library = new MockLibraryServer({
    auth,
    stores,
    products,
    persistence: persist('nexa-mock-library-v1.json'),
    ...options.library,
  });
  const orders = new MockOrderServer({
    auth,
    stores,
    products,
    library,
    persistence: persist('nexa-mock-orders-v1.json'),
    ...options.orders,
  });
  const earnings = new MockEarningsServer({
    auth,
    stores,
    orders,
    persistence: persist('nexa-mock-earnings-v1.json'),
  });
  const disputes = new MockDisputeServer({
    auth,
    stores,
    orders,
    library,
    earnings,
    persistence: persist('nexa-mock-disputes-v1.json'),
  });
  const chat = new MockChatServer({
    auth,
    stores,
    orders,
    persistence: persist('nexa-mock-chat-v1.json'),
  });
  const analytics = new MockAnalyticsServer({
    auth,
    stores,
    products,
    earnings,
    orders,
    persistence: persist('nexa-mock-analytics-v1.json'),
  });
  search.attachSales({ orders, earnings });
  const compliance = new MockComplianceServer({
    auth,
    stores,
    orders,
    earnings,
    disputes,
    persistence: persist('nexa-mock-compliance-v1.json'),
  });
  const admin = new MockAdminServer({
    auth,
    stores,
    products,
    library,
    orders,
    earnings,
    disputes,
    chat,
    compliance,
    environment: options.environment,
  });
  search.setFeaturedSource(() => admin.partC.homeFeaturedIds());
  const notifications = new MockNotificationServer({
    auth,
    orders,
    earnings,
    disputes,
    chat,
    persistence: persist('nexa-mock-notifications-v1.json'),
    flagOn: options.flagOn ?? ((flag) => admin.flagOn(flag)),
    seedInbox: options.seedInbox,
  });

  const anyFlagOn = (flag: string) =>
    options.flagOn
      ? options.flagOn(flag as NonNullable<CatalogueEntry['flag']>)
      : admin.flagOn(flag);
  const onboarding = new MockOnboardingServer({
    auth,
    stores,
    products,
    earnings,
    notifications,
    compliance,
    flagOn: anyFlagOn,
    persistence: persist('nexa-mock-onboarding-v1.json'),
  });

  const referrals = new MockReferralServer({
    auth,
    stores,
    products,
    orders,
    earnings,
    compliance,
    notifications,
    persistence: persist('nexa-mock-referrals-v1.json'),
    // The app passes its own flag reader (Dev settings overrides); otherwise the admin flags.
    flagOn: anyFlagOn,
    seed: options.seedReferrals,
  });
  onboarding.setReferrals(referrals);
  admin.attachReferrals(referrals);

  const servers = {
    server: auth,
    stores,
    products,
    library,
    orders,
    earnings,
    disputes,
    notifications,
    chat,
    search,
    analytics,
    admin,
    compliance,
    onboarding,
    referrals,
  };
  return {
    ...servers,
    auth,
    /** A fetch that answers from these servers (delay, failures and flags as options). */
    fetch: (fetchOptions: Omit<MockFetchOptions, keyof typeof servers> = {}) =>
      createMockFetch({ ...fetchOptions, ...servers }),
    /** Back to the fixtures: every server listens to the auth reset. */
    reset: () => auth.reset(),
  };
}

export type MockBackend = ReturnType<typeof createMockBackend>;
