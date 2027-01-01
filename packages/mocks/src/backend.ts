import { MockAdminServer } from './admin/server';
import { kemiHistory } from './fixtures/kemi';
import { MockAnalyticsServer } from './analytics/server';
import { MockAttributionServer } from './attribution/server';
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
import { MockBundleServer } from './bundles/server';
import { MockTipServer } from './tips/server';
import { MockImportServer } from './imports/server';
import { MockMemberContentServer } from './memberships/content';
import { MockMembershipServer } from './memberships/server';
import { MockPhysicalServer } from './physical/server';
import { MockPhysicalOrderServer } from './physical/orders';
import { MockServiceServer } from './services/server';
import { MockCampusServer } from './campus/server';
import { MockDiscoveryServer } from './discovery/server';
import { MockAirdropServer } from './earner/airdrops';
import { MockChallengeServer } from './earner/challenges';
import { MockLeaderboardServer } from './earner/leaderboards';
import { MockEarnerServer } from './earner/server';
import { MockCampaignServer } from './campaigns/server';
import { MockEventServer } from './events/server';
import { MockReviewServer } from './reviews/server';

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
  /** R2: how long an import job takes (0 = at once; the app uses a few seconds). */
  importJobMs?: number;
  /** R12: whether accounts used on one phone count as linked (the app's Dev switch). */
  linkSharedDevices?: () => boolean;
  /** R11: how long after a change the cached rating averages are rebuilt (default 20 s). */
  reviewAggregateDelayMs?: number;
};

/**
 * Every pretend server, wired together exactly once. Used by the app (in-process mock), the
 * shared local mock server (`pnpm mock:server`, F12) and tests, so they all behave the same.
 */
export function createMockBackend(options: MockBackendOptions = {}) {
  const persist = options.persistence ?? (() => memoryPersistence());
  // R1: every server reads release-module flags through one function (the app's mock passes
  // its own so Dev settings overrides apply; otherwise the admin panel's values).
  let admin: MockAdminServer | undefined;
  const flagOn = (flag: string) =>
    options.flagOn
      ? options.flagOn(flag as NonNullable<CatalogueEntry['flag']>)
      : (admin?.flagOn(flag) ?? false);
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
  products.setFlagSource(flagOn);
  // R7 student marketplace: campuses, verification and badges (other mocks read its facts).
  const campus = new MockCampusServer({
    auth,
    stores,
    products,
    persistence: persist('nexa-mock-campus-v1.json'),
    flagOn,
  });
  products.attachCampus(campus);
  stores.setStudentBadgeSource((ownerId) => campus.badgeOfUser(ownerId));
  search.setCampus(campus);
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
  const bundles = new MockBundleServer({
    auth,
    stores,
    products,
    library,
    persistence: persist('nexa-mock-bundles-v1.json'),
    flagOn,
  });
  orders.setBundles(bundles);
  const tips = new MockTipServer({
    auth,
    stores,
    orders,
    earnings,
    persistence: persist('nexa-mock-tips-v1.json'),
    flagOn,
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
    flagOn: (flag) => flagOn(flag),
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
  compliance.setFlagSource(flagOn);
  admin = new MockAdminServer({
    auth,
    stores,
    products,
    library,
    orders,
    earnings,
    disputes,
    chat,
    compliance,
    tips,
    bundles,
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
    flagOn: options.flagOn ?? ((flag) => admin!.flagOn(flag)),
    seedInbox: options.seedInbox,
  });

  const imports = new MockImportServer({
    auth,
    stores,
    products,
    persistence: persist('nexa-mock-imports-v1.json'),
    flagOn,
    jobMs: options.importJobMs ?? 0,
  });
  imports.setNotifier(async ({ event, userId, importId, detail }) => {
    await notifications.publish({
      event,
      userId,
      target: { type: 'import', id: importId },
      detail,
    });
  });
  admin.setImports(imports);

  // R3 memberships: invoices are orders; renewals run from the earnings clock.
  const memberships = new MockMembershipServer({
    auth,
    stores,
    orders,
    earnings,
    products,
    persistence: persist('nexa-mock-memberships-v1.json'),
    flagOn,
  });
  analytics.setMemberships((slug) => memberships.analyticsFacts(slug));
  admin.setMemberships(memberships);
  memberships.setNotifier(async (e) => {
    await notifications.publish(e);
  });
  // R3 Part B: posts, drip, broadcast and channels.
  const memberContent = new MockMemberContentServer({
    auth,
    stores,
    memberships,
    persistence: persist('nexa-mock-member-posts-v1.json'),
    flagOn,
  });
  memberships.attachContent(memberContent);
  memberContent.setNotifier(async (e) => {
    await notifications.publish(e);
  });
  search.setSupportedPostsSource((userId) => memberContent.supportedPosts(userId));

  // R4 physical listings, variants and stock (attaches itself to the products mock).
  const physical = new MockPhysicalServer({
    auth,
    stores,
    products,
    persistence: persist('nexa-mock-physical-v1.json'),
    flagOn,
    // R5: holds run on the earnings clock, like the accept window and auto-confirm.
    now: () => earnings.now(),
  });
  physical.setNotifier(async (e) => {
    await notifications.publish(e);
  });

  // R5 physical orders: cart, delivery, holds and the order state machine (proposed).
  const physicalOrders = new MockPhysicalOrderServer({
    auth,
    stores,
    products,
    physical,
    orders,
    earnings,
    disputes,
    persistence: persist('nexa-mock-physical-orders-v1.json'),
    flagOn,
  });
  physicalOrders.setNotifier(async (e) => {
    await notifications.publish(e);
  });
  admin.setPhysicalOrders(physicalOrders);
  admin.setCampus(campus);
  physicalOrders.setCampus(campus);
  campus.setVerifiedAgeLookup((id) => compliance.verifiedAdultOf(id));
  campus.setNotifier(async (e) => {
    await notifications.publish(e);
  });
  earnings.setCampus({
    isMinor: (id) => campus.isMinor(id),
    ready: async () => {
      await Promise.all([campus.ensureLoaded(), compliance.ready()]);
    },
  });

  // R12 Earner levels: read-only over earnings; one level-up event per line, ever.
  const earner = new MockEarnerServer({
    auth,
    stores,
    earnings,
    persistence: persist('nexa-mock-earner-v1.json'),
    flagOn,
    deliveryFeeKoboOf: (orderId) => physicalOrders.deliveryFeeKoboOf(orderId),
    storeWhatsappOf: (slug) => physicalOrders.storeWhatsappOf(slug),
    linkSharedDevices: options.linkSharedDevices,
  });
  earner.setNotifier(async (e) => {
    await notifications.publish(e);
  });
  admin.setEarner(earner);

  // R12 Part B: leaderboards, challenges with rewards, airdrops. All read the same orders.
  const growth = {
    auth,
    stores,
    earner,
    flagOn,
    suspended: (userId: string) => admin!.statusOf(userId) === 'suspended',
  };
  const leaderboards = new MockLeaderboardServer({
    ...growth,
    persistence: persist('nexa-mock-leaderboards-v1.json'),
  });
  const challenges = new MockChallengeServer({
    ...growth,
    leaderboards,
    addressOf: (userId, id) => physicalOrders.addressOf(userId, id),
    persistence: persist('nexa-mock-challenges-v1.json'),
  });
  const airdrops = new MockAirdropServer({
    ...growth,
    earnings,
    persistence: persist('nexa-mock-airdrops-v1.json'),
  });
  for (const s of [challenges, airdrops]) {
    s.setNotifier(async (e) => {
      await notifications.publish(e);
    });
  }
  admin.setEarnerGrowth({ leaderboards, challenges, airdrops });

  // R6: link clicks, tracking links and the attribution rule (stored on orders at creation).
  const attribution = new MockAttributionServer({
    auth,
    stores,
    products,
    persistence: persist('nexa-mock-attribution-v1.json'),
    now: () => earnings.now(),
    flagOn,
  });
  orders.setAttribution((input, storeSlug) => attribution.decide(input, storeSlug, earnings.now()));
  attribution.setHistory(() => kemiHistory(earnings.now()));
  analytics.setAttribution(attribution);
  analytics.setPhysicalOrders((slug) => physicalOrders.analyticsRecords(slug));
  // R11 reviews and badges (proposed): cached aggregates, the nightly badge job, admin queues.
  const reviews = new MockReviewServer({
    auth,
    stores,
    products,
    orders,
    library,
    earnings,
    disputes,
    persistence: persist('nexa-mock-reviews-v1.json'),
    flagOn,
    now: () => earnings.now(),
    aggregateDelayMs: options.reviewAggregateDelayMs,
  });
  reviews.setPhysicalOrders(physicalOrders);
  reviews.setScreening((text) => admin!.partB.keywordHitsOf(text));
  reviews.setSellerFacts({
    strikesOf: (id) => admin!.strikesOf(id),
    tierOf: (id) => compliance.tierOf(id),
  });
  reviews.setNotifier(async (e) => {
    await notifications.publish(e);
  });
  admin.setReviews(reviews);
  search.setRatingSource(
    (id) => reviews.averageOf(id),
    () => reviews.reviewsOn(),
  );

  // R14 campaigns: budgets are F6 orders; approvals reserve from the campaign escrow.
  const campaigns = new MockCampaignServer({
    auth,
    stores,
    orders,
    earnings,
    earner,
    campus,
    compliance,
    persistence: persist('nexa-mock-campaigns-v1.json'),
    flagOn,
    prohibitedCategory: (slug) => admin!.partB.prohibitedCategoryName(slug),
    trackingLink: (storeSlug, name) => attribution.campaignLink(storeSlug, name),
    trackingResults: (storeSlug, url) => analytics.campaignLinkResults(storeSlug, url),
  });
  admin.campaigns.attach(campaigns);
  campaigns.setNotifier(async (e) => {
    await notifications.publish(e);
  });

  // R15 events and tickets: orders of type `ticket`, money kept in `event_proceeds`.
  const events = new MockEventServer({
    auth,
    stores,
    orders,
    earnings,
    compliance,
    campus,
    campaigns,
    persistence: persist('nexa-mock-events-v1.json'),
    flagOn,
    prohibitedCategory: (slug) => admin!.partB.prohibitedCategoryName(slug),
    screeningHits: (words) => admin!.partB.keywordHitsOf(words),
    suspended: (userId) => admin!.statusOf(userId) === 'suspended',
    closeCase: (id) => disputes.settledByCancel(id),
  });
  events.setNotifier(async (e) => {
    await notifications.publish(e);
  });
  admin.events.attach(events);
  disputes.setTicketCases({
    facts: (orderId) => events.partB.caseFacts(orderId),
    check: (orderId) => events.partB.caseCheck(orderId),
    opened: (...a) => events.partB.caseOpened(...a),
    closed: (orderId) => events.partB.caseClosed(orderId),
    refunded: (...a) => events.partB.caseRefunded(...a),
  });
  search.setEventsSource(() => events.homeSection());

  // R9 services and escrow (proposed): service orders, the brief, deliveries and the timers.
  const services = new MockServiceServer({
    auth,
    stores,
    products,
    orders,
    earnings,
    disputes,
    persistence: persist('nexa-mock-services-v1.json'),
    flagOn,
    whatsappOf: (slug) => physicalOrders.storeWhatsappOf(slug),
  });
  // R9 retainers: memberships decide when a month is due and paid; services make its order.
  memberships.setRetainerOrders(services);
  services.setRetainers(memberships);
  admin.setServices(services);
  analytics.setServices((slug) => services.analyticsFacts(slug));
  services.setNotifier(async (e) => {
    await notifications.publish(e);
  });

  const onboarding = new MockOnboardingServer({
    auth,
    stores,
    products,
    earnings,
    notifications,
    compliance,
    tips,
    bundles,
    importsDone: (storeSlug) => imports.hasFinishedProductImport(storeSlug),
    membershipTierDone: (storeSlug) => memberships.hasLiveTier(storeSlug),
    campaignFunded: (userId) => campaigns.hasFunded(userId),
    eventHosted: (userId) => events.hasHosted(userId),
    studentVerified: (userId) => campus.isVerified(userId),
    persistence: persist('nexa-mock-onboarding-v1.json'),
    flagOn,
  });

  // R10: the For You feed, leaderboards and featured collections (proposed). It runs on the
  // earnings clock so "Advance time" starts and ends featured slots and collections.
  const discovery = new MockDiscoveryServer({
    auth,
    stores,
    products,
    persistence: persist('nexa-mock-discovery-v1.json'),
    salesLast7Days: () => search.salesLast7Days(),
    leaderboardPrivacy: leaderboards,
    sellerBlocked: (ownerId) =>
      admin!.statusOf(ownerId) !== 'active' || admin!.strikesOf(ownerId) > 0,
    personalisationOn: (userId) => compliance.personalisationOn(userId),
    feedSlots: () => admin!.partC.feedSlots(),
    flagOn,
    now: () => earnings.now(),
  });
  admin.partC.setDiscovery(discovery, () => earnings.now());
  admin.discovery.setDiscovery(discovery);
  search.setCollectionsSource(() => discovery.homeSection());
  const referrals = new MockReferralServer({
    auth,
    stores,
    products,
    orders,
    earnings,
    compliance,
    notifications,
    persistence: persist('nexa-mock-referrals-v1.json'),
    deliveryFeeKoboOf: (orderId) => physicalOrders.deliveryFeeKoboOf(orderId),
    // The app passes its own flag reader (Dev settings overrides); otherwise the admin flags.
    flagOn,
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
    tips,
    bundles,
    imports,
    onboarding,
    referrals,
    memberships,
    physicalOrders,
    services,
    campus,
    discovery,
    earner,
    leaderboards,
    challenges,
    airdrops,
    reviews,
    campaigns,
    events,
  };
  return {
    ...servers,
    auth,
    /** R4: inventory, reservations and restock alerts (also reachable as `products.physical`). */
    physical,
    /** R6: clicks, tracking links and the attribution rule (also `analytics.attribution`). */
    attribution,
    /** A fetch that answers from these servers (delay, failures and flags as options). */
    fetch: (fetchOptions: Omit<MockFetchOptions, keyof typeof servers> = {}) =>
      createMockFetch({ ...fetchOptions, ...servers }),
    /** Back to the fixtures: every server listens to the auth reset. */
    reset: () => auth.reset(),
  };
}

export type MockBackend = ReturnType<typeof createMockBackend>;
