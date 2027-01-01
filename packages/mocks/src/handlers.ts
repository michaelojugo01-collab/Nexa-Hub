import type { ApiErrorBody } from '@nexa/api-contract';

import type { MockAdminServer } from './admin/server';
import { appStatus, MAINTENANCE, type AppStatusFlags } from './app-status';
import type { MockServerOptions } from './auth/server';
import { MockAuthServer } from './auth/server';
import type { MockChatServer } from './chat/server';
import type { MockComplianceServer } from './compliance/server';
import type { MockOnboardingServer } from './onboarding/server';
import type { MockReferralServer } from './referrals/server';
import type { MockDisputeServer } from './disputes/server';
import type { MockEarningsServer } from './earnings/server';
import type { MockLibraryServer } from './library/server';
import type { MockNotificationServer } from './notifications/server';
import type { MockOrderServer } from './orders/server';
import type { MockProductServer } from './products/server';
import type { MockSearchServer } from './search/server';
import type { MockAnalyticsServer } from './analytics/server';
import type { MockStoreServer } from './stores/server';
import type { MockBundleServer } from './bundles/server';
import type { MockTipServer } from './tips/server';
import type { MockReviewServer } from './reviews/server';
import type { MockCampaignServer } from './campaigns/server';
import type { MockEventServer } from './events/server';
import type { MockImportServer } from './imports/server';
import type { MockMembershipServer } from './memberships/server';
import type { MockCampusServer } from './campus/server';
import {
  CAMPUS_SERVICE_CATEGORIES,
  CAMPUS_SERVICES_CATEGORY,
  CAMPUS_SERVICES_GROUP,
} from './campus/data';
import type { MockPhysicalOrderServer } from './physical/orders';
import type { MockServiceServer } from './services/server';
import type { MockDiscoveryServer } from './discovery/server';
import type { MockAirdropServer } from './earner/airdrops';
import type { MockChallengeServer } from './earner/challenges';
import type { MockLeaderboardServer } from './earner/leaderboards';
import type { MockEarnerServer } from './earner/server';
import { categories, discoverHomeEmpty } from './fixtures';
import { featureOff } from './feature-off';

export type MockScenario = 'default' | 'empty';

export type MockResponse = { status: number; body: unknown };

export type MockFlags = AppStatusFlags & {
  smsDown: boolean;
  rateLimited: boolean;
  /** Dev: act as a different device on device-bound endpoints (F5). */
  deviceOverride?: string | null;
  /** Dev: the checkout kill switch (F6). */
  checkoutDisabled?: boolean;
  /** Dev (F10): Home includes the featured section (R10 is off on the server by default). */
  homeFeatured?: boolean;
  /** Dev (F10): Home includes a section type the app doesn't know (it must be skipped). */
  homeUnknownSection?: boolean;
  /** Dev (F11): analytics answers DATA_NOT_READY (rollups still processing). */
  analyticsProcessing?: boolean;
  /** Kill switches (F12, set from the admin panel): new accounts refused. */
  signupsDisabled?: boolean;
  /** Kill switches (F12, proposed): publish and republish refused. */
  publishingDisabled?: boolean;
  /** Kill switches (F12, proposed): product file uploads refused. */
  uploadsDisabled?: boolean;
};

type Ctx = {
  params: Record<string, string>;
  query: Map<string, string>;
  scenario: MockScenario;
  body: Record<string, unknown>;
  authorization: string | undefined;
  flags: MockFlags;
  server: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  library: MockLibraryServer | undefined;
  orders: MockOrderServer | undefined;
  earnings: MockEarningsServer | undefined;
  disputes: MockDisputeServer | undefined;
  notifications: MockNotificationServer | undefined;
  chat: MockChatServer | undefined;
  search: MockSearchServer | undefined;
  analytics: MockAnalyticsServer | undefined;
  admin: MockAdminServer | undefined;
  compliance: MockComplianceServer | undefined;
  tips: MockTipServer | undefined;
  bundles: MockBundleServer | undefined;
  imports: MockImportServer | undefined;
  onboarding: MockOnboardingServer | undefined;
  referrals?: MockReferralServer | undefined;
  memberships: MockMembershipServer | undefined;
  physicalOrders: MockPhysicalOrderServer | undefined;
  services: MockServiceServer | undefined;
  campus: MockCampusServer | undefined;
  discovery: MockDiscoveryServer | undefined;
  earner: MockEarnerServer | undefined;
  leaderboards: MockLeaderboardServer | undefined;
  challenges: MockChallengeServer | undefined;
  airdrops: MockAirdropServer | undefined;
  reviews: MockReviewServer | undefined;
  campaigns: MockCampaignServer | undefined;
  events?: MockEventServer;
  headers: Record<string, string>;
};

type Handler = (ctx: Ctx) => MockResponse | Promise<MockResponse>;

const ok = (body: unknown): MockResponse => ({ status: 200, body });
const error = (status: number, body: ApiErrorBody): MockResponse => ({ status, body });

/** Opaque cursor, like the real API. Encodes the offset of the next item. */
const encodeCursor = (offset: number) => `cur_${offset.toString(36)}`;
const decodeCursor = (cursor: string) =>
  cursor.startsWith('cur_') ? parseInt(cursor.slice(4), 36) : NaN;

function paginate<T>(
  all: T[],
  query: Map<string, string>,
  defaultLimit: number,
  maxLimit = 50,
): MockResponse {
  const limit = Number(query.get('limit') ?? defaultLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    return error(400, {
      code: 'VALIDATION_ERROR',
      message: `limit must be between 1 and ${maxLimit}.`,
    });
  }
  const cursor = query.get('cursor');
  const offset = cursor ? decodeCursor(cursor) : 0;
  if (Number.isNaN(offset)) {
    return error(400, { code: 'VALIDATION_ERROR', message: 'Invalid cursor.' });
  }
  const data = all.slice(offset, offset + limit);
  const next = offset + limit;
  return ok({ data, nextCursor: next < all.length ? encodeCursor(next) : null });
}

const noEarnings = () => error(404, { code: 'NOT_FOUND', message: 'No mock earnings' });
const noChat = () => error(404, { code: 'NOT_FOUND', message: 'No mock chat' });
const noNotifications = () => error(404, { code: 'NOT_FOUND', message: 'No mock notifications' });
const noDisputes = () => error(404, { code: 'NOT_FOUND', message: 'No mock disputes' });
const noOrders = () => error(404, { code: 'NOT_FOUND', message: 'No mock orders' });
const noLibrary = () => error(404, { code: 'NOT_FOUND', message: 'No mock library' });
const noAnalytics = () => error(404, { code: 'NOT_FOUND', message: 'No mock analytics' });
const noSearch = () => error(404, { code: 'NOT_FOUND', message: 'No mock search' });
const noDiscovery = () => error(404, { code: 'NOT_FOUND', message: 'No mock discovery' });
const rateLimited = () =>
  error(429, { code: 'RATE_LIMITED', message: 'Too many searches. Try again in a minute.' });
const emptySearch = (kind: string) =>
  ok({
    kind: kind === 'stores' ? 'stores' : 'products',
    query: '',
    correctedQuery: null,
    total: 0,
    counts: { products: 0, stores: 0 },
    facets: { types: [], categories: [], priceRanges: [] },
    sort: 'relevance',
    data: [],
    nextCursor: null,
  });

const noReferrals = () => error(404, { code: 'NOT_FOUND', message: 'No mock referrals' });
const q = (query: Map<string, string>, key: string) => query.get(key) ?? undefined;
const noImports = () => error(404, { code: 'NOT_FOUND', message: 'No mock imports' });
const noOnboarding = () => error(404, { code: 'NOT_FOUND', message: 'No mock onboarding' });
const noCompliance = () => error(404, { code: 'NOT_FOUND', message: 'No mock compliance' });
const noAdmin = () => error(404, { code: 'NOT_FOUND', message: 'No mock admin' });
const noR1 = () => error(404, { code: 'NOT_FOUND', message: 'No mock for this release module' });
const noCampus = () => featureOff('The student marketplace isn’t available yet.');
const noEarner = () => error(404, { code: 'NOT_FOUND', message: 'No mock Earner' });
const noEvents = () => error(404, { code: 'NOT_FOUND', message: 'No mock events' });
const noCampaigns = () => error(404, { code: 'NOT_FOUND', message: 'No mock campaigns' });
const noMemberships = () => error(404, { code: 'NOT_FOUND', message: 'No mock memberships' });
const noPhysicalOrders = () =>
  error(404, { code: 'NOT_FOUND', message: 'No mock physical orders' });
const noServices = () => error(404, { code: 'NOT_FOUND', message: 'No mock services' });
const noPhysical = () => error(404, { code: 'NOT_FOUND', message: 'No mock physical products' });

/** A list result from a server, paginated here (`{ data, nextCursor }`). */
async function pageOf<T>(
  result: Promise<{ status: number; body: unknown }>,
  query: Map<string, string>,
  defaultLimit = 20,
): Promise<MockResponse> {
  const r = await result;
  return r.status === 200 ? paginate(r.body as T[], query, defaultLimit) : r;
}

/** R11: a review list paginated here, with the server's cached summary on every page. */
async function summaryPage(
  result: Promise<{ status: number; body: unknown }>,
  query: Map<string, string>,
): Promise<MockResponse> {
  const r = await result;
  if (r.status !== 200) return r;
  const body = r.body as { data: unknown[]; summary: unknown };
  const page = paginate(body.data, query, 20);
  return page.status === 200 ? ok({ ...(page.body as object), summary: body.summary }) : page;
}

/** R3: a channel's messages (oldest first), paginated, with the read-only line. */
async function channelPage(
  result: Promise<{ status: number; body: unknown }>,
  query: Map<string, string>,
): Promise<MockResponse> {
  const r = await result;
  if (r.status !== 200) return r;
  const body = r.body as { data: unknown[]; readOnlyLine: string };
  const page = paginate(body.data, query, 50, 100);
  return page.status === 200
    ? { status: 200, body: { ...(page.body as object), readOnlyLine: body.readOnlyLine } }
    : page;
}

/** F12: kill switches and restricted sellers, for publish/republish/upload. */
async function sellingBlocked(
  ctx: Ctx,
  kind: 'publishing' | 'uploads',
): Promise<MockResponse | null> {
  if (kind === 'publishing' && ctx.flags.publishingDisabled) {
    return error(503, {
      code: 'PUBLISHING_DISABLED',
      message: 'Publishing is paused for a short while. Your product is saved as a draft.',
    });
  }
  if (kind === 'uploads' && ctx.flags.uploadsDisabled) {
    return error(503, {
      code: 'UPLOADS_DISABLED',
      message: 'Uploads are paused for a short while. Your draft is saved; try again later.',
    });
  }
  const who = await ctx.server.resolveUser(ctx.authorization);
  if ('user' in who && who.user && ctx.admin?.statusOf(who.user.id) === 'restricted') {
    return error(403, {
      code: 'ACCOUNT_RESTRICTED',
      message: 'Your account is restricted, so you can’t sell for now. Contact support@nexahub.ng.',
    });
  }
  return null;
}

const route = (method: string, path: string, handler: Handler) => {
  const keys: string[] = [];
  const pattern = new RegExp(
    `^${path.replace(/\{(\w+)\}/g, (_, key: string) => {
      keys.push(key);
      return '([^/]+)';
    })}$`,
  );
  return { method, pattern, keys, handler };
};

const routes = [
  // Auth
  route('POST', '/v1/auth/otp/request', ({ server, body, flags, authorization }) =>
    server.requestOtp(body, flags, authorization),
  ),
  route('POST', '/v1/auth/otp/verify', ({ server, body, flags }) => server.verifyOtp(body, flags)),
  route('POST', '/v1/auth/refresh', ({ server, body }) => server.refresh(body)),
  route('POST', '/v1/auth/logout', ({ server, body }) => server.logout(body)),

  // Me
  route('GET', '/v1/me', ({ server, authorization }) => server.getMe(authorization)),
  route('PATCH', '/v1/me', ({ server, authorization, body }) =>
    server.updateMe(authorization, body),
  ),
  route('DELETE', '/v1/me', ({ server, authorization, body, headers }) =>
    server.deleteMe(authorization, body, headers['x-step-up-token']),
  ),
  route('POST', '/v1/me/seller', ({ server, authorization, body }) =>
    server.becomeSeller(authorization, body),
  ),
  route('POST', '/v1/me/email/verification', ({ server, authorization }) =>
    server.sendEmailVerification(authorization),
  ),
  route('GET', '/v1/me/data-export', ({ server, authorization }) =>
    server.getDataExport(authorization),
  ),
  route('POST', '/v1/me/data-export', ({ server, authorization }) =>
    server.requestDataExport(authorization),
  ),
  route('GET', '/v1/me/deletion', ({ compliance, authorization }) =>
    compliance ? compliance.getDeletion(authorization) : noCompliance(),
  ),
  route('POST', '/v1/me/deletion/cancel', ({ server, authorization }) =>
    server.cancelDeletion(authorization),
  ),

  // Legal, consents, verification (F13, proposed)
  route('GET', '/v1/legal/documents', ({ compliance, authorization }) =>
    compliance ? compliance.listDocuments(authorization) : noCompliance(),
  ),
  route('GET', '/v1/legal/documents/{id}', ({ compliance, params, query }) =>
    compliance
      ? compliance.getDocument(
          params.id!,
          query.get('version') ? Number(query.get('version')) : undefined,
        )
      : noCompliance(),
  ),
  route('GET', '/v1/legal/required', ({ compliance, authorization }) =>
    compliance ? compliance.required(authorization) : noCompliance(),
  ),
  route('GET', '/v1/legal/acceptances', ({ compliance, authorization }) =>
    compliance ? compliance.listAcceptances(authorization) : noCompliance(),
  ),
  route('POST', '/v1/legal/acceptances', ({ compliance, authorization, body }) =>
    compliance ? compliance.accept(authorization, body) : noCompliance(),
  ),
  route('GET', '/v1/me/consents', ({ compliance, authorization }) =>
    compliance ? compliance.getConsents(authorization) : noCompliance(),
  ),
  route('PATCH', '/v1/me/consents', ({ compliance, authorization, body }) =>
    compliance
      ? compliance.updateConsents(authorization, body as { consents?: Record<string, unknown> })
      : noCompliance(),
  ),
  // Onboarding (proposed)
  route('GET', '/v1/me/onboarding', ({ onboarding, authorization }) =>
    onboarding ? onboarding.get(authorization) : noOnboarding(),
  ),
  route('PATCH', '/v1/me/onboarding', ({ onboarding, authorization, body }) =>
    onboarding ? onboarding.update(authorization, body) : noOnboarding(),
  ),
  route('GET', '/v1/explainers', ({ onboarding }) =>
    onboarding ? onboarding.explainers() : noOnboarding(),
  ),
  route('GET', '/v1/announcements', ({ onboarding, authorization, query }) =>
    onboarding
      ? onboarding.announcements(authorization, {
          cursor: query.get('cursor') ?? undefined,
          limit: query.get('limit') ?? undefined,
        })
      : noOnboarding(),
  ),
  route('GET', '/v1/onboarding/product-ideas', ({ onboarding, authorization, query }) =>
    onboarding
      ? onboarding.ideas(authorization, {
          category: query.get('category') ?? undefined,
          cursor: query.get('cursor') ?? undefined,
          limit: query.get('limit') ?? undefined,
        })
      : noOnboarding(),
  ),
  route('GET', '/v1/me/verification', ({ compliance, authorization }) =>
    compliance ? compliance.getVerification(authorization) : noCompliance(),
  ),
  route('POST', '/v1/me/verification/tier1', ({ compliance, authorization, body }) =>
    compliance ? compliance.startTier1(authorization, body) : noCompliance(),
  ),
  route('POST', '/v1/me/verification/documents/uploads', ({ compliance, authorization, body }) =>
    compliance ? compliance.requestUpload(authorization, body) : noCompliance(),
  ),
  route('POST', '/v1/me/verification/documents', ({ compliance, authorization, body }) =>
    compliance ? compliance.attachDocument(authorization, body) : noCompliance(),
  ),
  route('POST', '/v1/me/verification/tier2', ({ compliance, authorization }) =>
    compliance ? compliance.submitTier2(authorization) : noCompliance(),
  ),

  route('GET', '/v1/usernames/availability', ({ server, authorization, query }) =>
    server.checkUsername(authorization, query.get('username') ?? ''),
  ),

  // Discovery
  route(
    'GET',
    '/v1/discover/home',
    async ({ scenario, products, search, authorization, flags }) => {
      if (scenario === 'empty') return ok(discoverHomeEmpty);
      if (search) return search.home(authorization, flags);
      return ok(await products.discoverHome());
    },
  ),
  route('GET', '/v1/discover/trending', ({ scenario, search, query }) => {
    if (!search) return noSearch();
    if (scenario === 'empty') return ok({ data: [], nextCursor: null });
    return search.trending(query);
  }),
  route(
    'GET',
    '/v1/search',
    async ({ scenario, search, query, authorization, flags, onboarding }) => {
      if (!search) return noSearch();
      if (flags.rateLimited) return rateLimited();
      // The Welcome card's "search" item (onboarding) completes from the server seeing a search.
      await onboarding?.noteSearch(authorization, query.get('q') ?? undefined);
      if (scenario === 'empty') return emptySearch(query.get('kind') ?? 'products');
      return search.search(authorization, query);
    },
  ),
  // Events and seller analytics (F11). Literal paths before /{id}.
  route('POST', '/v1/events', async ({ analytics, authorization, body, onboarding, discovery }) => {
    await onboarding?.noteEvents(authorization, body.events);
    await discovery?.noteEvents(authorization, body.events);
    return analytics ? analytics.ingest(authorization, body) : ok({ accepted: 0, rejected: 0 });
  }),
  route('GET', '/v1/analytics/metrics', ({ analytics, authorization }) =>
    analytics ? analytics.metrics(authorization) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/summary', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.summary(authorization, query, flags) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/timeseries', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.timeseries(authorization, query, flags) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/breakdown', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.breakdown(authorization, query, flags) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/products', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.productsTable(authorization, query, flags) : noAnalytics(),
  ),
  route(
    'GET',
    '/v1/analytics/products/{id}',
    ({ analytics, authorization, query, flags, params }) =>
      analytics ? analytics.product(authorization, params.id ?? '', query, flags) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/customers', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.customers(authorization, query, flags) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/funnel', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.funnel(authorization, query, flags) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/sources', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.sources(authorization, query, flags) : noAnalytics(),
  ),
  // R6 (proposed): restock list, buyer areas and delivery performance.
  route('GET', '/v1/analytics/restock', ({ analytics, authorization, flags }) =>
    analytics ? analytics.restock(authorization, flags) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/areas', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.areas(authorization, query, flags) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/delivery', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.delivery(authorization, query, flags) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/heatmap', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.heatmap(authorization, query, flags) : noAnalytics(),
  ),
  route('GET', '/v1/analytics/insights', ({ analytics, authorization, query, flags }) =>
    analytics ? analytics.insights(authorization, query, flags) : noAnalytics(),
  ),
  route('POST', '/v1/analytics/insights/{id}/dismiss', ({ analytics, authorization, params }) =>
    analytics ? analytics.dismissInsight(authorization, params.id ?? '') : noAnalytics(),
  ),
  route('GET', '/v1/analytics/dashboard', ({ analytics, authorization }) =>
    analytics ? analytics.dashboard(authorization) : noAnalytics(),
  ),
  route('PUT', '/v1/analytics/dashboard', ({ analytics, authorization, body }) =>
    analytics ? analytics.saveDashboard(authorization, body) : noAnalytics(),
  ),
  route('POST', '/v1/analytics/exports', ({ analytics, authorization, body, flags }) =>
    analytics ? analytics.createExport(authorization, body, flags) : noAnalytics(),
  ),
  // R10 (proposed): For You feed, feedback, leaderboards and featured collections.
  route('GET', '/v1/feed', ({ discovery, authorization, query }) =>
    discovery ? discovery.feed(authorization, query) : noDiscovery(),
  ),
  route('POST', '/v1/feed/feedback', ({ discovery, authorization, body }) =>
    discovery ? discovery.sendFeedback(authorization, body ?? {}) : noDiscovery(),
  ),
  route('DELETE', '/v1/feed/feedback/{id}', ({ discovery, authorization, params }) =>
    discovery ? discovery.undoFeedback(authorization, params.id ?? '') : noDiscovery(),
  ),
  route('GET', '/v1/leaderboards/creators', ({ discovery, authorization, query }) =>
    discovery ? discovery.topCreators(authorization, query) : noDiscovery(),
  ),
  route('GET', '/v1/leaderboards/products', ({ discovery, authorization, query }) =>
    discovery ? discovery.trendingProducts(authorization, query) : noDiscovery(),
  ),
  route('PATCH', '/v1/me/store/leaderboard', ({ discovery, authorization, body }) =>
    discovery ? discovery.updateLeaderboardSettings(authorization, body ?? {}) : noDiscovery(),
  ),
  route('GET', '/v1/collections', ({ discovery, query }) =>
    discovery ? discovery.listCollections(query) : noDiscovery(),
  ),
  route('GET', '/v1/collections/{slug}', ({ discovery, params }) =>
    discovery ? discovery.getCollection(params.slug ?? '') : noDiscovery(),
  ),
  // R6: tracking links and link clicks (proposed). Literal paths before /{id}.
  route('POST', '/v1/links/clicks', ({ analytics, body }) =>
    analytics?.attribution ? analytics.attribution.recordClick(body) : noAnalytics(),
  ),
  route('GET', '/v1/tracking-links', ({ analytics, authorization, query }) =>
    analytics ? analytics.listTrackingLinks(authorization, query) : noAnalytics(),
  ),
  route('POST', '/v1/tracking-links', ({ analytics, authorization, body }) =>
    analytics ? analytics.createTrackingLink(authorization, body) : noAnalytics(),
  ),
  route('POST', '/v1/tracking-links/{id}/archive', ({ analytics, authorization, params }) =>
    analytics ? analytics.archiveTrackingLink(authorization, params.id ?? '') : noAnalytics(),
  ),
  route('GET', '/v1/tracking-links/{id}', ({ analytics, authorization, query, params }) =>
    analytics ? analytics.getTrackingLink(authorization, params.id ?? '', query) : noAnalytics(),
  ),
  route('GET', '/v1/search/suggestions', ({ scenario, search, query, flags }) => {
    if (!search) return noSearch();
    if (flags.rateLimited) return rateLimited();
    if (scenario === 'empty') return ok({ data: [], nextCursor: null });
    return search.suggestions(query.get('q') ?? '');
  }),
  route('GET', '/v1/discover/categories', ({ query, scenario, products }) => {
    if (scenario === 'empty') return paginate([], query, 50);
    // R7: the campus services group (and its sub-categories by ?group=) while the flag is on.
    const student = products.studentOn();
    const group = query.get('group');
    if (group) {
      return paginate(
        student && group === CAMPUS_SERVICES_GROUP ? CAMPUS_SERVICE_CATEGORIES : [],
        query,
        50,
      );
    }
    return paginate(student ? [...categories, CAMPUS_SERVICES_CATEGORY] : categories, query, 50);
  }),
  route(
    'GET',
    '/v1/products',
    async ({ query, scenario, stores, products, search, authorization }) => {
      if (query.get('owner') === 'me') {
        return products.listMine(authorization, query.get('state'), (all) =>
          paginate(all, query, 20),
        );
      }
      let storeSlug = query.get('storeSlug');
      if (storeSlug) {
        const found = await stores.productStore(authorization, storeSlug);
        if (found.error) return found.error;
        storeSlug = found.slug;
      }
      // productStore() already allowed this store (public, or the owner's own private one).
      const kind = query.get('kind');
      const all =
        scenario === 'empty'
          ? []
          : (await products.listed(storeSlug ?? undefined, !!storeSlug)).filter(
              (p) => !kind || p.kind === kind,
            );
      // F10: stable cursors (new products while paging cause no duplicates or gaps).
      if (search) return search.newest(all, query, storeSlug ?? null);
      return paginate(all, query, 20);
    },
  ),

  // Products (F4). Literal sub-paths before /v1/products/{id}.
  route('GET', '/v1/product-types', ({ products }) => products.listTypes()),
  route('GET', '/v1/tags', ({ products, query }) =>
    products.listTags(query.get('q') ?? '', Number(query.get('limit') ?? 10)),
  ),
  route('GET', '/v1/fees/preview', ({ products, query }) =>
    products.feePreview(Number(query.get('priceKobo'))),
  ),
  // R9 services and escrow (proposed): categories, checkout by package, the brief, deliveries,
  // revisions, notes, files and the seller's inbox.
  route('GET', '/v1/service-categories', ({ products, query }) =>
    products.listServiceCategories(query.get('typeCode')),
  ),
  route('POST', '/v1/checkout/service', ({ services: s, authorization, body, headers, flags }) =>
    s
      ? s.checkout(authorization, body, headers['idempotency-key'], {
          checkoutDisabled: flags.checkoutDisabled,
        })
      : noServices(),
  ),
  route('GET', '/v1/orders/{id}/requirements', ({ services: s, authorization, params }) =>
    s ? s.getRequirements(authorization, params.id ?? '') : noServices(),
  ),
  route('PUT', '/v1/orders/{id}/requirements', ({ services: s, authorization, params, body }) =>
    s ? s.saveRequirements(authorization, params.id ?? '', body) : noServices(),
  ),
  route('POST', '/v1/orders/{id}/notes', ({ services: s, authorization, params, body }) =>
    s ? s.addBuyerNote(authorization, params.id ?? '', body) : noServices(),
  ),
  route('POST', '/v1/orders/{id}/approve', ({ services: s, authorization, params }) =>
    s ? s.approve(authorization, params.id ?? '') : noServices(),
  ),
  route('POST', '/v1/orders/{id}/revision', ({ services: s, authorization, params, body }) =>
    s ? s.requestRevision(authorization, params.id ?? '', body) : noServices(),
  ),
  route('POST', '/v1/orders/{id}/cancel-late', ({ services: s, authorization, params }) =>
    s ? s.cancelLate(authorization, params.id ?? '') : noServices(),
  ),
  route('GET', '/v1/orders/{id}/files/{fileId}/access', ({ services: s, authorization, params }) =>
    s ? s.fileAccess(authorization, params.id ?? '', params.fileId ?? '') : noServices(),
  ),
  route('POST', '/v1/service-files/uploads', ({ services: s, authorization, body }) =>
    s ? s.requestUpload(authorization, body) : noServices(),
  ),
  route('GET', '/v1/me/sales/services', ({ services: s, authorization, query }) =>
    s
      ? s.listSales(authorization, query.get('tab') ?? undefined, query.get('cursor') ?? undefined)
      : noServices(),
  ),
  route('GET', '/v1/me/sales/services/{id}', ({ services: s, authorization, params }) =>
    s ? s.getSale(authorization, params.id ?? '') : noServices(),
  ),
  route(
    'POST',
    '/v1/me/sales/services/{id}/deliver',
    ({ services: s, authorization, params, body, headers }) =>
      s
        ? s.deliver(authorization, params.id ?? '', body, headers['idempotency-key'])
        : noServices(),
  ),
  route(
    'POST',
    '/v1/me/sales/services/{id}/notes',
    ({ services: s, authorization, params, body }) =>
      s ? s.addSellerNote(authorization, params.id ?? '', body) : noServices(),
  ),
  route(
    'POST',
    '/v1/me/sales/services/{id}/decline',
    ({ services: s, authorization, params, body }) =>
      s ? s.decline(authorization, params.id ?? '', body) : noServices(),
  ),
  route(
    'POST',
    '/v1/me/sales/services/{id}/cancel-no-brief',
    ({ services: s, authorization, params }) =>
      s ? s.cancelNoBrief(authorization, params.id ?? '') : noServices(),
  ),

  // R5 physical orders (proposed): cart, addresses, delivery quotes, checkout, seller actions.
  route('GET', '/v1/cart', ({ physicalOrders: p, authorization }) =>
    p ? p.getCart(authorization) : noPhysicalOrders(),
  ),
  route('DELETE', '/v1/cart', ({ physicalOrders: p, authorization }) =>
    p ? p.clearCart(authorization) : noPhysicalOrders(),
  ),
  route('POST', '/v1/cart/items', ({ physicalOrders: p, authorization, body }) =>
    p ? p.addItem(authorization, body) : noPhysicalOrders(),
  ),
  route('PATCH', '/v1/cart/items/{lineId}', ({ physicalOrders: p, authorization, params, body }) =>
    p ? p.updateItem(authorization, params.lineId ?? '', body) : noPhysicalOrders(),
  ),
  route('DELETE', '/v1/cart/items/{lineId}', ({ physicalOrders: p, authorization, params }) =>
    p ? p.removeItem(authorization, params.lineId ?? '') : noPhysicalOrders(),
  ),
  route('POST', '/v1/cart/delivery-quotes', ({ physicalOrders: p, authorization, body }) =>
    p ? p.quote(authorization, body) : noPhysicalOrders(),
  ),
  route('GET', '/v1/me/addresses', ({ physicalOrders: p, authorization }) =>
    p ? p.listAddresses(authorization) : noPhysicalOrders(),
  ),
  route('POST', '/v1/me/addresses', ({ physicalOrders: p, authorization, body }) =>
    p ? p.createAddress(authorization, body as never) : noPhysicalOrders(),
  ),
  route('PATCH', '/v1/me/addresses/{id}', ({ physicalOrders: p, authorization, params, body }) =>
    p ? p.updateAddress(authorization, params.id ?? '', body as never) : noPhysicalOrders(),
  ),
  route('DELETE', '/v1/me/addresses/{id}', ({ physicalOrders: p, authorization, params }) =>
    p ? p.deleteAddress(authorization, params.id ?? '') : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/checkout/physical',
    ({ physicalOrders: p, authorization, body, headers, flags }) =>
      p
        ? p.checkout(authorization, body, headers['idempotency-key'], {
            checkoutDisabled: flags.checkoutDisabled,
          })
        : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/orders/{id}/confirm-received',
    ({ physicalOrders: p, authorization, params }) =>
      p ? p.confirmReceived(authorization, params.id ?? '') : noPhysicalOrders(),
  ),
  // R5 Part B: returns, problems, WhatsApp, courier booking (proposed).
  route('GET', '/v1/orders/{id}/return', ({ physicalOrders: p, authorization, params }) =>
    p ? p.getReturn(authorization, params.id ?? '') : noPhysicalOrders(),
  ),
  route('POST', '/v1/orders/{id}/return', ({ physicalOrders: p, authorization, params, body }) =>
    p ? p.requestReturn(authorization, params.id ?? '', body) : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/orders/{id}/return/escalate',
    ({ physicalOrders: p, authorization, params, body }) =>
      p ? p.escalateReturn(authorization, params.id ?? '', body ?? {}) : noPhysicalOrders(),
  ),
  route('POST', '/v1/orders/{id}/problem', ({ physicalOrders: p, authorization, params, body }) =>
    p ? p.reportProblem(authorization, params.id ?? '', body) : noPhysicalOrders(),
  ),
  route('GET', '/v1/me/order-updates', ({ physicalOrders: p, authorization }) =>
    p ? p.getOrderUpdates(authorization) : noPhysicalOrders(),
  ),
  route('PUT', '/v1/me/order-updates', ({ physicalOrders: p, authorization, body }) =>
    p ? p.setOrderUpdates(authorization, body) : noPhysicalOrders(),
  ),
  route('GET', '/v1/me/store/whatsapp', ({ physicalOrders: p, authorization }) =>
    p ? p.getStoreWhatsapp(authorization) : noPhysicalOrders(),
  ),
  route('PUT', '/v1/me/store/whatsapp', ({ physicalOrders: p, authorization, body }) =>
    p ? p.startStoreWhatsapp(authorization, body) : noPhysicalOrders(),
  ),
  route('POST', '/v1/me/store/whatsapp/verify', ({ physicalOrders: p, authorization, body }) =>
    p ? p.verifyStoreWhatsapp(authorization, body) : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/me/sales/physical/{id}/courier-quotes',
    ({ physicalOrders: p, authorization, params }) =>
      p ? p.quoteCourierForSale(authorization, params.id ?? '') : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/me/sales/physical/{id}/return/{action}',
    ({ physicalOrders: p, authorization, params, body }) =>
      p
        ? p.actOnReturn(authorization, params.id ?? '', params.action ?? '', body ?? {})
        : noPhysicalOrders(),
  ),
  route('GET', '/v1/me/sales/physical', ({ physicalOrders: p, authorization, query }) =>
    p ? p.listSales(authorization, query) : noPhysicalOrders(),
  ),
  route('GET', '/v1/me/sales/physical/{id}', ({ physicalOrders: p, authorization, params }) =>
    p ? p.getSale(authorization, params.id ?? '') : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/me/sales/physical/{id}/accept',
    ({ physicalOrders: p, authorization, params }) =>
      p ? p.accept(authorization, params.id ?? '') : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/me/sales/physical/{id}/decline',
    ({ physicalOrders: p, authorization, params, body }) =>
      p ? p.decline(authorization, params.id ?? '', body) : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/me/sales/physical/{id}/pack',
    ({ physicalOrders: p, authorization, params }) =>
      p ? p.pack(authorization, params.id ?? '') : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/me/sales/physical/{id}/dispatch',
    ({ physicalOrders: p, authorization, params, body }) =>
      p ? p.dispatch(authorization, params.id ?? '', body) : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/me/sales/physical/{id}/tracking-updates',
    ({ physicalOrders: p, authorization, params, body }) =>
      p ? p.addTracking(authorization, params.id ?? '', body) : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/me/sales/physical/{id}/mark-delivered',
    ({ physicalOrders: p, authorization, params }) =>
      p ? p.markSaleDelivered(authorization, params.id ?? '') : noPhysicalOrders(),
  ),
  route(
    'POST',
    '/v1/me/sales/physical/{id}/confirm-pickup',
    ({ physicalOrders: p, authorization, params, body }) =>
      p ? p.confirmPickup(authorization, params.id ?? '', body) : noPhysicalOrders(),
  ),
  // R4 physical listings and stock (proposed). Literal paths before /v1/products/{id}.
  route('GET', '/v1/physical-categories', ({ products }) =>
    products.physical ? products.physical.categories() : noPhysical(),
  ),
  route('GET', '/v1/delivery-areas', ({ products }) =>
    products.physical ? products.physical.areas() : noPhysical(),
  ),
  route('GET', '/v1/me/inventory', ({ products, authorization, query }) =>
    products.physical ? products.physical.inventory(authorization, query) : noPhysical(),
  ),
  route(
    'POST',
    '/v1/me/inventory/{id}/adjust',
    ({ products, authorization, params, body, headers }) =>
      products.physical
        ? products.physical.adjust(
            authorization,
            params.id ?? '',
            body as never,
            headers['idempotency-key'] ?? headers['Idempotency-Key'],
          )
        : noPhysical(),
  ),
  route('GET', '/v1/me/inventory/{id}/movements', ({ products, authorization, params, query }) =>
    products.physical
      ? products.physical.movements(authorization, params.id ?? '', query.get('cursor'))
      : noPhysical(),
  ),
  route('GET', '/v1/me/store/delivery-defaults', ({ products, authorization }) =>
    products.physical ? products.physical.getDefaults(authorization) : noPhysical(),
  ),
  route('PUT', '/v1/me/store/delivery-defaults', ({ products, authorization, body }) =>
    products.physical ? products.physical.setDefaults(authorization, body as never) : noPhysical(),
  ),
  route('POST', '/v1/products/{id}/suggestions', ({ products, authorization, params, body }) =>
    products.physical
      ? products.physical.suggest(authorization, params.id ?? '', body.photoId)
      : noPhysical(),
  ),
  route('PUT', '/v1/products/{id}/photos', ({ products, authorization, params, body }) =>
    products.physical
      ? products.physical.arrangePhotos(authorization, params.id ?? '', body.order)
      : noPhysical(),
  ),
  route('PUT', '/v1/products/{id}/variants', ({ products, authorization, params, body }) =>
    products.physical
      ? products.physical.setVariants(authorization, params.id ?? '', body as never)
      : noPhysical(),
  ),
  route('POST', '/v1/products/{id}/restock-alerts', ({ products, authorization, params, body }) =>
    products.physical
      ? products.physical.requestAlert(authorization, params.id ?? '', body?.variantId)
      : noPhysical(),
  ),
  route(
    'DELETE',
    '/v1/products/{id}/restock-alerts',
    ({ products, authorization, params, query }) =>
      products.physical
        ? products.physical.cancelAlert(authorization, params.id ?? '', query.get('variantId'))
        : noPhysical(),
  ),
  route('POST', '/v1/products', ({ products, authorization, body }) =>
    products.create(authorization, body as never),
  ),
  route('GET', '/v1/products/{id}', ({ products, authorization, params }) =>
    products.get(authorization, params.id ?? ''),
  ),
  route('PATCH', '/v1/products/{id}', ({ products, authorization, params, body }) =>
    products.update(authorization, params.id ?? '', body as never),
  ),
  route(
    'POST',
    '/v1/products/{id}/uploads',
    async (ctx) =>
      (await sellingBlocked(ctx, 'uploads')) ??
      ctx.products.startUpload(ctx.authorization, ctx.params.id ?? '', ctx.body as never),
  ),
  route(
    'POST',
    '/v1/products/{id}/uploads/{uploadId}/complete',
    ({ products, authorization, params, body }) =>
      products.completeUpload(
        authorization,
        params.id ?? '',
        params.uploadId ?? '',
        body.parts as never,
      ),
  ),
  route('DELETE', '/v1/products/{id}/uploads/{uploadId}', ({ products, authorization, params }) =>
    products.abortUpload(authorization, params.id ?? '', params.uploadId ?? ''),
  ),
  route(
    'POST',
    '/v1/products/{id}/publish',
    async (ctx) =>
      (await sellingBlocked(ctx, 'publishing')) ??
      ctx.products.publish(ctx.authorization, ctx.params.id ?? '', ctx.body.visibility as never),
  ),
  route('POST', '/v1/products/{id}/unpublish', ({ products, authorization, params }) =>
    products.unpublish(authorization, params.id ?? ''),
  ),
  route(
    'POST',
    '/v1/products/{id}/republish',
    async (ctx) =>
      (await sellingBlocked(ctx, 'publishing')) ??
      ctx.products.republish(ctx.authorization, ctx.params.id ?? ''),
  ),

  // Public web (F3)
  route(
    'GET',
    '/v1/stores/{storeSlug}/products/{productSlug}',
    async ({ products, orders, params, authorization }) => {
      let res: MockResponse = await products.getPublic(
        params.storeSlug ?? '',
        params.productSlug ?? '',
      );
      // R4: whether this signed-in viewer asked to hear when it's back.
      const phys = (res.body as { id?: string; physical?: object } | null)?.physical;
      if (res.status === 200 && phys && products.physical && authorization) {
        const body = res.body as { id: string; physical: object };
        const alert = await products.physical.hasAlert(authorization, body.id);
        if (alert !== undefined) {
          res = { ...res, body: { ...body, physical: { ...body.physical, restockAlert: alert } } };
        }
      }
      // Proposed (F6): who the signed-in viewer is to this product. Never for signed-out reads.
      if (res.status === 200 && orders && authorization) {
        const body = res.body as { id: string };
        return {
          ...res,
          body: { ...body, viewer: await orders.viewerFor(authorization, body.id) },
        };
      }
      return res;
    },
  ),
  route('GET', '/v1/users/{username}', ({ stores, params }) =>
    stores.getPublicProfile(params.username ?? ''),
  ),
  route('GET', '/v1/sitemap', async ({ products, events, query, scenario }) =>
    paginate(
      scenario === 'empty'
        ? []
        : [...(await products.sitemapEntries()), ...((await events?.sitemapEntries()) ?? [])],
      query,
      1000,
      1000,
    ),
  ),

  // Library (F5)
  route('GET', '/v1/library', async ({ library, authorization, query }) => {
    if (!library) return noLibrary();
    const res = await library.list(authorization, query.get('tab'), query.get('q'));
    return res.status === 200 ? paginate(res.body as unknown[], query, 20) : res;
  }),
  route('GET', '/v1/library/{id}/access', ({ library, authorization, params, flags }) =>
    library ? library.access(authorization, params.id ?? '', flags.deviceOverride) : noLibrary(),
  ),
  route('POST', '/v1/library/{id}/progress', ({ library, authorization, params, body }) =>
    library ? library.saveProgress(authorization, params.id ?? '', body) : noLibrary(),
  ),
  route('POST', '/v1/library/{id}/downloads', ({ library, authorization, params, body, flags }) =>
    library
      ? library.requestDownload(
          authorization,
          params.id ?? '',
          body as { downloadId?: string },
          flags.deviceOverride,
        )
      : noLibrary(),
  ),
  route('GET', '/v1/library/{id}/devices', ({ library, authorization, params, flags }) =>
    library
      ? library.listDevices(authorization, params.id ?? '', flags.deviceOverride)
      : noLibrary(),
  ),
  route(
    'DELETE',
    '/v1/library/{id}/devices/{deviceId}',
    ({ library, authorization, params, flags }) =>
      library
        ? library.removeDevice(
            authorization,
            params.id ?? '',
            params.deviceId ?? '',
            flags.deviceOverride,
          )
        : noLibrary(),
  ),
  route('POST', '/v1/reports', ({ library, chat, tips, memberships, authorization, body }) => {
    // R3: a post or a broadcast message.
    const reportType = (body.target as { type?: string } | undefined)?.type;
    if (reportType === 'post' || reportType === 'broadcast') {
      return memberships?.content
        ? memberships.content.report(authorization, body)
        : noMemberships();
    }
    // R1: a seller reports a tip message (target type tip).
    if ((body.target as { type?: string } | undefined)?.type === 'tip') {
      return tips ? tips.report(authorization, body as never) : noR1();
    }
    // Chat reports carry a target (message, conversation or user); products don't.
    if (body.target) return chat ? chat.report(authorization, body) : noChat();
    return library ? library.createReport(authorization, body) : noLibrary();
  }),

  // R11: reviews and badges (proposed; 404 while their flags are off).
  route('GET', '/v1/orders/{id}/review-eligibility', ({ reviews, authorization, params }) =>
    reviews ? reviews.eligibility(authorization, params.id ?? '') : noR1(),
  ),
  route('POST', '/v1/reviews', ({ reviews, authorization, body }) =>
    reviews ? reviews.create(authorization, body) : noR1(),
  ),
  route('PATCH', '/v1/reviews/{id}', ({ reviews, authorization, params, body }) =>
    reviews ? reviews.update(authorization, params.id ?? '', body) : noR1(),
  ),
  route('DELETE', '/v1/reviews/{id}', ({ reviews, authorization, params }) =>
    reviews ? reviews.remove(authorization, params.id ?? '') : noR1(),
  ),
  route('PUT', '/v1/reviews/{id}/reply', ({ reviews, authorization, params, body }) =>
    reviews ? reviews.reply(authorization, params.id ?? '', body) : noR1(),
  ),
  route('POST', '/v1/reviews/{id}/reports', ({ reviews, authorization, params, body }) =>
    reviews ? reviews.report(authorization, params.id ?? '', body) : noR1(),
  ),
  route('GET', '/v1/me/reviews', async ({ reviews, authorization, query }) => {
    if (!reviews) return noR1();
    const r = await reviews.mine(authorization);
    if (r.status !== 200) return r;
    const body = r.body as { data: unknown[]; waiting: unknown[] };
    const page = paginate(body.data, query, 20);
    return page.status === 200
      ? ok({ ...(page.body as object), waiting: query.get('cursor') ? [] : body.waiting })
      : page;
  }),
  route('GET', '/v1/products/{id}/reviews', ({ reviews, authorization, params, query }) =>
    reviews
      ? summaryPage(reviews.publicList(authorization, { productId: params.id ?? '' }, query), query)
      : noR1(),
  ),
  route('GET', '/v1/stores/{slug}/reviews', ({ reviews, authorization, params, query }) =>
    reviews
      ? summaryPage(
          reviews.publicList(authorization, { storeSlug: params.slug ?? '' }, query),
          query,
        )
      : noR1(),
  ),
  route('GET', '/v1/seller/reviews', async ({ reviews, authorization, query }) => {
    if (!reviews) return noR1();
    const r = await reviews.sellerList(authorization, query);
    if (r.status !== 200) return r;
    const body = r.body as { data: unknown[]; summary: unknown; unrepliedCount: number };
    const page = paginate(body.data, query, 20);
    return page.status === 200
      ? ok({ ...(page.body as object), summary: body.summary, unrepliedCount: body.unrepliedCount })
      : page;
  }),
  route('GET', '/v1/seller/reviews/{id}', ({ reviews, authorization, params }) =>
    reviews ? reviews.sellerGet(authorization, params.id ?? '') : noR1(),
  ),
  route('GET', '/v1/stores/{slug}/badges', ({ reviews, params }) =>
    reviews ? reviews.storeBadges(params.slug ?? '') : noR1(),
  ),
  route('GET', '/v1/me/badges', ({ reviews, authorization }) =>
    reviews ? reviews.myBadges(authorization) : noR1(),
  ),
  route('GET', '/v1/analytics/reviews', ({ reviews, authorization, query }) =>
    reviews ? reviews.analytics(authorization, query) : noR1(),
  ),
  route('GET', '/admin/v1/reviews', ({ admin, authorization, query }) =>
    admin ? pageOf(admin.reviews.list(authorization, query), query) : noAdmin(),
  ),
  route('POST', '/admin/v1/reviews/{id}/{action}', ({ admin, authorization, params, body }) =>
    admin
      ? admin.reviews.act(authorization, params.id ?? '', params.action ?? '', body as never)
      : noAdmin(),
  ),
  route('GET', '/admin/v1/review-alerts', ({ admin, authorization, query }) =>
    admin ? pageOf(admin.reviews.alerts(authorization), query) : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/review-alerts/{id}/{action}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.reviews.actOnAlert(
            authorization,
            params.id ?? '',
            params.action ?? '',
            body as never,
          )
        : noAdmin(),
  ),
  route('POST', '/admin/v1/badges/run', ({ admin, authorization, body }) =>
    admin ? admin.reviews.run(authorization, body as never) : noAdmin(),
  ),
  route('GET', '/admin/v1/badges', ({ admin, authorization, query }) =>
    admin ? pageOf(admin.reviews.candidates(authorization, query), query) : noAdmin(),
  ),
  route('POST', '/admin/v1/badges/{id}/{action}', ({ admin, authorization, params, body }) =>
    admin
      ? admin.reviews.decide(authorization, params.id ?? '', params.action ?? '', body as never)
      : noAdmin(),
  ),
  route('GET', '/admin/v1/badge-criteria', ({ admin, authorization }) =>
    admin ? admin.reviews.getCriteria(authorization) : noAdmin(),
  ),
  route('PUT', '/admin/v1/badge-criteria', ({ admin, authorization, body }) =>
    admin ? admin.reviews.putCriteria(authorization, body as never) : noAdmin(),
  ),
  // R1: tips (proposed). A tip is an order: POST /v1/orders with type tip.
  route('GET', '/v1/stores/{slug}/tip-settings', ({ tips, authorization, params }) =>
    tips ? tips.storeSettings(authorization, params.slug ?? '') : noR1(),
  ),
  route('GET', '/v1/stores/{slug}/supporters', ({ tips, authorization, params, query }) =>
    tips
      ? tips.supporters(
          authorization,
          params.slug ?? '',
          query.get('month') ?? null,
          query.get('cursor') ?? null,
          Number(query.get('limit') ?? 20),
        )
      : noR1(),
  ),
  route('GET', '/v1/me/tip-settings', ({ tips, authorization }) =>
    tips ? tips.mySettings(authorization) : noR1(),
  ),
  route('PATCH', '/v1/me/tip-settings', ({ tips, authorization, body }) =>
    tips ? tips.updateMySettings(authorization, body as never) : noR1(),
  ),
  route('GET', '/v1/me/tips/{id}', ({ tips, authorization, params }) =>
    tips ? tips.receivedTip(authorization, params.id ?? '') : noR1(),
  ),

  // R12 Earner (proposed).
  route('GET', '/v1/me/earner', ({ earner, authorization }) =>
    earner ? earner.getMine(authorization) : noEarner(),
  ),
  route('GET', '/v1/me/earner/history', async ({ earner, authorization, query }) => {
    if (!earner) return noEarner();
    const all = await earner.history(authorization);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('POST', '/v1/me/earner/level-ups/{id}/seen', ({ earner, authorization, params }) =>
    earner ? earner.markSeen(authorization, params.id ?? '') : noEarner(),
  ),
  route('GET', '/v1/me/earner/card', ({ earner, authorization, query }) =>
    earner ? earner.card(authorization, query.get('show') ?? null) : noEarner(),
  ),
  // R12 Part B (proposed).
  route('GET', '/v1/leaderboards', ({ leaderboards }) => leaderboards?.hub() ?? noEarner()),
  route('GET', '/v1/leaderboards/earners', async ({ leaderboards, authorization, query }) => {
    if (!leaderboards) return noEarner();
    const board = await leaderboards.earners(authorization, query);
    if (!board.body || !('entries' in board.body)) return board as MockResponse;
    const page = paginate(board.body.entries, query, 20);
    return page.status === 200 ? ok({ ...board.body.head, ...(page.body as object) }) : page;
  }),
  route('GET', '/v1/me/leaderboard-privacy', ({ leaderboards, authorization }) =>
    leaderboards ? leaderboards.getPrivacy(authorization) : noEarner(),
  ),
  route('PUT', '/v1/me/leaderboard-privacy', ({ leaderboards, authorization, body }) =>
    leaderboards ? leaderboards.setPrivacy(authorization, body) : noEarner(),
  ),
  // ── Campaigns (R14, proposed) ──────────────────────────────────────
  route('GET', '/v1/campaigns/options', ({ campaigns, authorization }) =>
    campaigns ? campaigns.optionsView(authorization) : noCampaigns(),
  ),
  // R15 events and tickets (proposed)
  route('GET', '/v1/ticketing/options', ({ events: s, authorization }) =>
    s ? s.eventOptions(authorization) : noEvents(),
  ),
  route('GET', '/v1/ticketing/home', ({ events: s, authorization, query }) =>
    s ? s.sections(authorization, query.get('state') ?? undefined) : noEvents(),
  ),
  route('GET', '/v1/ticketing/events', async ({ events: s, authorization, query }) => {
    if (!s) return noEvents();
    const all = await s.listEvents(authorization, query);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('GET', '/v1/ticketing/events/{id}', ({ events: s, authorization, params }) =>
    s ? s.getEvent(authorization, params.id ?? '') : noEvents(),
  ),
  route('POST', '/v1/ticketing/events/{id}/quote', ({ events: s, authorization, params, body }) =>
    s ? s.quote(authorization, params.id ?? '', body) : noEvents(),
  ),
  route(
    'POST',
    '/v1/ticketing/events/{id}/reservations',
    ({ events: s, authorization, params, body }) =>
      s ? s.reserve(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('GET', '/v1/ticketing/reservations/{id}', ({ events: s, authorization, params }) =>
    s ? s.getReservation(authorization, params.id ?? '') : noEvents(),
  ),
  route('DELETE', '/v1/ticketing/reservations/{id}', ({ events: s, authorization, params }) =>
    s ? s.release(authorization, params.id ?? '') : noEvents(),
  ),
  route(
    'POST',
    '/v1/ticketing/reservations/{id}/checkout',
    ({ events: s, authorization, params, body }) =>
      s ? s.checkout(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('GET', '/v1/ticketing/transfers', async ({ events: s, authorization, query }) => {
    if (!s) return noEvents();
    const all = await s.listTransfers(authorization);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('GET', '/v1/ticketing/transfers/{id}', ({ events: s, authorization, params }) =>
    s ? s.getTransfer(authorization, params.id ?? '') : noEvents(),
  ),
  route(
    'POST',
    '/v1/ticketing/transfers/{id}/accept',
    ({ events: s, authorization, params, body }) =>
      s ? s.acceptTransfer(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('POST', '/v1/ticketing/transfers/{id}/cancel', ({ events: s, authorization, params }) =>
    s ? s.cancelTransfer(authorization, params.id ?? '') : noEvents(),
  ),
  route('GET', '/v1/me/tickets', async ({ events: s, authorization, query }) => {
    if (!s) return noEvents();
    const all = await s.listTickets(authorization, query);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('GET', '/v1/me/tickets/{id}', ({ events: s, authorization, params }) =>
    s ? s.getTicket(authorization, params.id ?? '') : noEvents(),
  ),
  route('POST', '/v1/me/tickets/{id}/transfer', ({ events: s, authorization, params, body }) =>
    s ? s.startTransfer(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('GET', '/v1/me/campus-groups', ({ events: s, authorization }) =>
    s ? s.listGroups(authorization) : noEvents(),
  ),
  route('POST', '/v1/me/campus-groups', ({ events: s, authorization, body }) =>
    s ? s.createGroup(authorization, body) : noEvents(),
  ),
  route('GET', '/v1/me/events', async ({ events: s, authorization, query }) => {
    if (!s) return noEvents();
    const all = await s.listMine(authorization);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('POST', '/v1/me/events', ({ events: s, authorization, body }) =>
    s ? s.createEvent(authorization, body) : noEvents(),
  ),
  route('GET', '/v1/me/events/{id}', ({ events: s, authorization, params }) =>
    s ? s.getMine(authorization, params.id ?? '') : noEvents(),
  ),
  route('PATCH', '/v1/me/events/{id}', ({ events: s, authorization, params, body }) =>
    s ? s.updateEvent(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('DELETE', '/v1/me/events/{id}', ({ events: s, authorization, params }) =>
    s ? s.deleteEvent(authorization, params.id ?? '') : noEvents(),
  ),
  route('POST', '/v1/me/events/{id}/images', ({ events: s, authorization, params, body }) =>
    s ? s.addImage(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('DELETE', '/v1/me/events/{id}/images/{imageId}', ({ events: s, authorization, params }) =>
    s ? s.removeImage(authorization, params.id ?? '', params.imageId ?? '') : noEvents(),
  ),
  route('POST', '/v1/me/events/{id}/submit', ({ events: s, authorization, params, body }) =>
    s ? s.submitEvent(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('POST', '/v1/me/events/{id}/pause', ({ events: s, authorization, params, body }) =>
    s ? s.setSales(authorization, params.id ?? '', 'pause', body) : noEvents(),
  ),
  route('POST', '/v1/me/events/{id}/resume', ({ events: s, authorization, params, body }) =>
    s ? s.setSales(authorization, params.id ?? '', 'resume', body) : noEvents(),
  ),
  route('GET', '/v1/me/events/{id}/promo-codes', ({ events: s, authorization, params }) =>
    s ? s.listPromos(authorization, params.id ?? '') : noEvents(),
  ),
  route('POST', '/v1/me/events/{id}/promo-codes', ({ events: s, authorization, params, body }) =>
    s ? s.savePromo(authorization, params.id ?? '', null, body) : noEvents(),
  ),
  route(
    'PATCH',
    '/v1/me/events/{id}/promo-codes/{codeId}',
    ({ events: s, authorization, params, body }) =>
      s ? s.savePromo(authorization, params.id ?? '', params.codeId ?? '', body) : noEvents(),
  ),
  // R15 Part B
  route('POST', '/v1/me/tickets/{id}/join', ({ events: s, authorization, params }) =>
    s ? s.partB.join(authorization, params.id ?? '') : noEvents(),
  ),
  route('POST', '/v1/me/tickets/{id}/refund', ({ events: s, authorization, params }) =>
    s ? s.partB.refund(authorization, params.id ?? '') : noEvents(),
  ),
  route('PUT', '/v1/me/tickets/{id}/review', ({ events: s, authorization, params, body }) =>
    s ? s.partB.review(authorization, params.id ?? '', body) : noEvents(),
  ),
  route(
    'GET',
    '/v1/ticketing/events/{id}/updates',
    async ({ events: s, authorization, query, params }) => {
      if (!s) return noEvents();
      const all = await s.partB.guestUpdates(authorization, params.id ?? '');
      return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
    },
  ),
  route(
    'GET',
    '/v1/ticketing/events/{id}/reviews',
    async ({ events: s, authorization, params, query }) => {
      if (!s) return noEvents();
      const all = await s.partB.reviews(authorization, params.id ?? '');
      if (all.error) return all.error;
      const page = paginate(all.rows, query, 20);
      return page.status === 200
        ? { ...page, body: { ...(page.body as object), ratingLabel: all.ratingLabel } }
        : page;
    },
  ),
  route('POST', '/v1/me/events/{id}/details', ({ events: s, authorization, params, body }) =>
    s ? s.partB.changeDetails(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('POST', '/v1/me/events/{id}/postpone', ({ events: s, authorization, params, body }) =>
    s ? s.partB.postpone(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('POST', '/v1/me/events/{id}/cancel', ({ events: s, authorization, params, body }) =>
    s ? s.partB.cancel(authorization, params.id ?? '', body) : noEvents(),
  ),
  route(
    'GET',
    '/v1/me/events/{id}/updates',
    async ({ events: s, authorization, query, params }) => {
      if (!s) return noEvents();
      const all = await s.partB.myUpdates(authorization, params.id ?? '');
      return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
    },
  ),
  route('POST', '/v1/me/events/{id}/updates', ({ events: s, authorization, params, body }) =>
    s ? s.partB.sendUpdate(authorization, params.id ?? '', body) : noEvents(),
  ),
  route(
    'GET',
    '/v1/me/events/{id}/attendees',
    async ({ events: s, authorization, params, query }) => {
      if (!s) return noEvents();
      const all = await s.partB.attendees(authorization, params.id ?? '', query);
      if (all.error) return all.error;
      const page = paginate(all.rows, query, 20);
      return page.status === 200
        ? {
            ...page,
            body: {
              ...(page.body as object),
              countLabel: all.countLabel,
              contactNote: all.contactNote,
            },
          }
        : page;
    },
  ),
  route('GET', '/v1/me/events/{id}/attendees/export', ({ events: s, authorization, params }) =>
    s ? s.partB.exportAttendees(authorization, params.id ?? '') : noEvents(),
  ),
  route('GET', '/v1/me/events/{id}/staff', ({ events: s, authorization, params }) =>
    s ? s.partB.listStaff(authorization, params.id ?? '') : noEvents(),
  ),
  route('POST', '/v1/me/events/{id}/staff', ({ events: s, authorization, params, body }) =>
    s ? s.partB.addStaff(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('DELETE', '/v1/me/events/{id}/staff/{staffId}', ({ events: s, authorization, params }) =>
    s ? s.partB.removeStaff(authorization, params.id ?? '', params.staffId ?? '') : noEvents(),
  ),
  route('GET', '/v1/me/events/{id}/money', ({ events: s, authorization, params }) =>
    s ? s.partB.getMoney(authorization, params.id ?? '') : noEvents(),
  ),
  route('POST', '/v1/me/events/{id}/early-payout', ({ events: s, authorization, params, body }) =>
    s ? s.partB.requestEarly(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('GET', '/v1/ticketing/door', async ({ events: s, authorization, query }) => {
    if (!s) return noEvents();
    const all = await s.partB.doorEvents(authorization);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('GET', '/v1/ticketing/door/{id}', ({ events: s, authorization, params }) =>
    s ? s.partB.doorStatus(authorization, params.id ?? '') : noEvents(),
  ),
  route('GET', '/v1/ticketing/door/{id}/pack', ({ events: s, authorization, params }) =>
    s ? s.partB.pack(authorization, params.id ?? '') : noEvents(),
  ),
  route('POST', '/v1/ticketing/door/{id}/scans', ({ events: s, authorization, params, body }) =>
    s ? s.partB.sync(authorization, params.id ?? '', body) : noEvents(),
  ),
  route('GET', '/v1/campaigns', async ({ campaigns, authorization, query }) => {
    if (!campaigns) return noCampaigns();
    const all = await campaigns.list(authorization, query);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('GET', '/v1/campaigns/{id}', ({ campaigns, authorization, params }) =>
    campaigns ? campaigns.get(authorization, params.id ?? '') : noCampaigns(),
  ),
  route('POST', '/v1/campaigns/{id}/join', ({ campaigns, authorization, params, body }) =>
    campaigns ? campaigns.join(authorization, params.id ?? '', body) : noCampaigns(),
  ),
  route('GET', '/v1/campaigns/{id}/assets', ({ campaigns, authorization, params }) =>
    campaigns ? campaigns.assets(authorization, params.id ?? '') : noCampaigns(),
  ),
  route(
    'POST',
    '/v1/campaigns/{id}/submissions',
    ({ campaigns, authorization, params, body, headers }) =>
      campaigns
        ? campaigns.submitPost(authorization, params.id ?? '', body, headers['idempotency-key'])
        : noCampaigns(),
  ),
  route('GET', '/v1/me/submissions', async ({ campaigns, authorization, query }) => {
    if (!campaigns) return noCampaigns();
    const all = await campaigns.mySubmissions(authorization, query);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('GET', '/v1/me/submissions/{id}', ({ campaigns, authorization, params }) =>
    campaigns ? campaigns.submission(authorization, params.id ?? '') : noCampaigns(),
  ),
  route('POST', '/v1/me/submissions/{id}/withdraw', ({ campaigns, authorization, params }) =>
    campaigns ? campaigns.withdraw(authorization, params.id ?? '') : noCampaigns(),
  ),
  route('GET', '/v1/me/social-accounts', ({ campaigns, authorization }) =>
    campaigns ? campaigns.listAccounts(authorization) : noCampaigns(),
  ),
  route('POST', '/v1/me/social-accounts', ({ campaigns, authorization, body }) =>
    campaigns ? campaigns.addAccount(authorization, body) : noCampaigns(),
  ),
  route('DELETE', '/v1/me/social-accounts/{id}', ({ campaigns, authorization, params }) =>
    campaigns ? campaigns.removeAccount(authorization, params.id ?? '') : noCampaigns(),
  ),
  route('POST', '/v1/me/social-accounts/{id}/check', ({ campaigns, authorization, params }) =>
    campaigns ? campaigns.checkAccount(authorization, params.id ?? '') : noCampaigns(),
  ),
  route('POST', '/v1/me/social-accounts/{id}/code', ({ campaigns, authorization, params }) =>
    campaigns ? campaigns.renewCode(authorization, params.id ?? '') : noCampaigns(),
  ),
  route('GET', '/v1/me/campaigns', async ({ campaigns, authorization, query }) => {
    if (!campaigns) return noCampaigns();
    const all = await campaigns.listMine(authorization);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('POST', '/v1/me/campaigns', ({ campaigns, authorization, body }) =>
    campaigns ? campaigns.create(authorization, body) : noCampaigns(),
  ),
  route('POST', '/v1/me/campaigns/estimate', ({ campaigns, authorization, body }) =>
    campaigns ? campaigns.estimate(authorization, body) : noCampaigns(),
  ),
  route('GET', '/v1/me/campaigns/{id}', ({ campaigns, authorization, params }) =>
    campaigns ? campaigns.getMine(authorization, params.id ?? '') : noCampaigns(),
  ),
  route('PATCH', '/v1/me/campaigns/{id}', ({ campaigns, authorization, params, body }) =>
    campaigns ? campaigns.update(authorization, params.id ?? '', body) : noCampaigns(),
  ),
  route('DELETE', '/v1/me/campaigns/{id}', ({ campaigns, authorization, params }) =>
    campaigns ? campaigns.remove(authorization, params.id ?? '') : noCampaigns(),
  ),
  route('POST', '/v1/me/campaigns/{id}/assets', ({ campaigns, authorization, params, body }) =>
    campaigns ? campaigns.addAsset(authorization, params.id ?? '', body) : noCampaigns(),
  ),
  route(
    'DELETE',
    '/v1/me/campaigns/{id}/assets/{assetId}',
    ({ campaigns, authorization, params }) =>
      campaigns
        ? campaigns.removeAsset(authorization, params.id ?? '', params.assetId ?? '')
        : noCampaigns(),
  ),
  route('POST', '/v1/me/campaigns/{id}/submit', ({ campaigns, authorization, params, body }) =>
    campaigns ? campaigns.submit(authorization, params.id ?? '', body) : noCampaigns(),
  ),
  route(
    'POST',
    '/v1/me/campaigns/{id}/fund',
    ({ campaigns, authorization, params, body, headers }) =>
      campaigns
        ? campaigns.fund(authorization, params.id ?? '', body, headers['idempotency-key'])
        : noCampaigns(),
  ),
  route('POST', '/v1/me/campaigns/{id}/pause', ({ campaigns, authorization, params, body }) =>
    campaigns ? campaigns.setPaused(authorization, params.id ?? '', true, body) : noCampaigns(),
  ),
  route('POST', '/v1/me/campaigns/{id}/resume', ({ campaigns, authorization, params, body }) =>
    campaigns ? campaigns.setPaused(authorization, params.id ?? '', false, body) : noCampaigns(),
  ),
  route('POST', '/v1/me/campaigns/{id}/end', ({ campaigns, authorization, params, body }) =>
    campaigns ? campaigns.end(authorization, params.id ?? '', body) : noCampaigns(),
  ),
  route('GET', '/v1/me/campaigns/{id}/statement', ({ campaigns, authorization, params }) =>
    campaigns ? campaigns.statement(authorization, params.id ?? '') : noCampaigns(),
  ),
  route('POST', '/v1/me/submissions/{id}/insights', ({ campaigns, authorization, params, body }) =>
    campaigns ? campaigns.addInsights(authorization, params.id ?? '', body) : noCampaigns(),
  ),
  route('POST', '/v1/me/submissions/{id}/dispute', ({ campaigns, authorization, params, body }) =>
    campaigns ? campaigns.dispute(authorization, params.id ?? '', body) : noCampaigns(),
  ),
  route('GET', '/v1/me/brand', ({ campaigns, authorization }) =>
    campaigns ? campaigns.getBrand(authorization) : noCampaigns(),
  ),
  route('PUT', '/v1/me/brand', ({ campaigns, authorization, body }) =>
    campaigns ? campaigns.applyBrand(authorization, body) : noCampaigns(),
  ),
  route('GET', '/v1/leaderboards/clippers', async ({ campaigns, authorization, query }) => {
    if (!campaigns) return noCampaigns();
    const board = await campaigns.topClippers(authorization, query);
    if (!board.body || !('entries' in board.body)) return board as MockResponse;
    const page = paginate(board.body.entries, query, 20);
    return page.status === 200 ? ok({ ...board.body.head, ...(page.body as object) }) : page;
  }),
  route('PUT', '/v1/leaderboards/clippers/me', ({ campaigns, authorization, body }) =>
    campaigns ? campaigns.setClipperPrivacy(authorization, body) : noCampaigns(),
  ),
  route(
    'GET',
    '/v1/me/campaigns/{id}/submissions',
    async ({ campaigns, authorization, params, query }) => {
      if (!campaigns) return noCampaigns();
      const all = await campaigns.campaignPosts(
        authorization,
        params.id ?? '',
        query.get('group') ?? null,
      );
      return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
    },
  ),
  route(
    'POST',
    '/v1/me/campaigns/{id}/submissions/{submissionId}/approve',
    ({ campaigns, authorization, params, body }) =>
      campaigns
        ? campaigns.approve(authorization, params.id ?? '', params.submissionId ?? '', body)
        : noCampaigns(),
  ),
  route(
    'POST',
    '/v1/me/campaigns/{id}/submissions/{submissionId}/reject',
    ({ campaigns, authorization, params, body }) =>
      campaigns
        ? campaigns.reject(authorization, params.id ?? '', params.submissionId ?? '', body)
        : noCampaigns(),
  ),
  route(
    'POST',
    '/v1/me/campaigns/{id}/submissions/{submissionId}/escalate',
    ({ campaigns, authorization, params, body }) =>
      campaigns
        ? campaigns.escalate(authorization, params.id ?? '', params.submissionId ?? '', body)
        : noCampaigns(),
  ),
  route('GET', '/v1/challenges', async ({ challenges, authorization, query }) => {
    if (!challenges) return noEarner();
    const all = await challenges.list(authorization, query.get('status') ?? null);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('GET', '/v1/challenges/{id}', ({ challenges, authorization, params }) =>
    challenges ? challenges.get(authorization, params.id ?? '') : noEarner(),
  ),
  route('POST', '/v1/challenges/{id}/join', ({ challenges, authorization, params }) =>
    challenges ? challenges.join(authorization, params.id ?? '') : noEarner(),
  ),
  route(
    'GET',
    '/v1/challenges/{id}/results',
    async ({ challenges, authorization, params, query }) => {
      if (!challenges) return noEarner();
      const found = await challenges.results(authorization, params.id ?? '');
      if (!found.body || !('winners' in found.body)) return found as MockResponse;
      const page = paginate(found.body.winners, query, 20);
      return page.status === 200 ? ok({ note: found.body.note, ...(page.body as object) }) : page;
    },
  ),
  route('GET', '/v1/me/rewards', async ({ challenges, authorization, query }) => {
    if (!challenges) return noEarner();
    const all = await challenges.rewards(authorization);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('GET', '/v1/me/rewards/{id}', ({ challenges, authorization, params }) =>
    challenges ? challenges.reward(authorization, params.id ?? '') : noEarner(),
  ),
  route('POST', '/v1/me/rewards/{id}/claim', ({ challenges, authorization, params, body }) =>
    challenges ? challenges.claim(authorization, params.id ?? '', body) : noEarner(),
  ),
  route('GET', '/v1/me/airdrops', async ({ airdrops, authorization, query }) => {
    if (!airdrops) return noEarner();
    const all = await airdrops.mine(authorization);
    return Array.isArray(all.body) ? paginate(all.body, query, 20) : (all as MockResponse);
  }),
  route('POST', '/v1/me/airdrops/{id}/seen', ({ airdrops, authorization, params }) =>
    airdrops ? airdrops.markSeen(authorization, params.id ?? '') : noEarner(),
  ),
  route('GET', '/admin/v1/leaderboard-exclusions', ({ admin, authorization, query }) =>
    admin ? admin.growth.listExclusions(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/leaderboard-exclusions', ({ admin, authorization, body }) =>
    admin ? admin.growth.exclude(authorization, body) : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/leaderboard-exclusions/{userId}/remove',
    ({ admin, authorization, params, body }) =>
      admin ? admin.growth.include(authorization, params.userId ?? '', body) : noAdmin(),
  ),
  route('GET', '/admin/v1/challenges', ({ admin, authorization, query }) =>
    admin ? admin.growth.listChallenges(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/challenges', ({ admin, authorization, body }) =>
    admin ? admin.growth.createChallenge(authorization, body) : noAdmin(),
  ),
  route('GET', '/admin/v1/challenges/{id}', ({ admin, authorization, params }) =>
    admin ? admin.growth.getChallenge(authorization, params.id ?? '') : noAdmin(),
  ),
  route('PATCH', '/admin/v1/challenges/{id}', ({ admin, authorization, params, body }) =>
    admin ? admin.growth.updateChallenge(authorization, params.id ?? '', body) : noAdmin(),
  ),
  route('POST', '/admin/v1/challenges/{id}/{action}', ({ admin, authorization, params, body }) =>
    admin
      ? admin.growth.actOnChallenge(authorization, params.id ?? '', params.action ?? '', body)
      : noAdmin(),
  ),
  route('GET', '/admin/v1/reward-claims', ({ admin, authorization, query }) =>
    admin ? admin.growth.listClaims(authorization, query) : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/reward-claims/{id}/{action}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.growth.actOnClaim(authorization, params.id ?? '', params.action ?? '', body)
        : noAdmin(),
  ),
  route('GET', '/admin/v1/reward-stock', ({ admin, authorization }) =>
    admin ? admin.growth.getStock(authorization) : noAdmin(),
  ),
  route('PUT', '/admin/v1/reward-stock', ({ admin, authorization, body }) =>
    admin ? admin.growth.setStock(authorization, body) : noAdmin(),
  ),
  route('GET', '/admin/v1/campaigns', ({ admin, authorization, query }) =>
    admin ? admin.campaigns.list(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/campaigns', ({ admin, authorization, body }) =>
    admin ? admin.campaigns.propose(authorization, body) : noAdmin(),
  ),
  route('GET', '/admin/v1/campaigns/{id}', ({ admin, authorization, params }) =>
    admin ? admin.campaigns.get(authorization, params.id ?? '') : noAdmin(),
  ),
  route('POST', '/admin/v1/campaigns/{id}/{action}', ({ admin, authorization, params, body }) =>
    admin
      ? admin.campaigns.act(authorization, params.id ?? '', params.action ?? '', body)
      : noAdmin(),
  ),
  route('GET', '/admin/v1/campaign-accounts', ({ admin, authorization, query }) =>
    admin ? admin.campaigns.listAccounts(authorization, query) : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/campaign-accounts/{id}/{action}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.campaigns.decideAccount(authorization, params.id ?? '', params.action ?? '', body)
        : noAdmin(),
  ),
  route('GET', '/admin/v1/campaign-posts', ({ admin, authorization, query }) =>
    admin ? admin.campaigns.listPosts(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/campaign-posts/{id}', ({ admin, authorization, params }) =>
    admin ? admin.campaigns.getPost(authorization, params.id ?? '') : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/campaign-posts/{id}/{action}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.campaigns.actOnPost(authorization, params.id ?? '', params.action ?? '', body)
        : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/campaign-people/{id}/{action}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.campaigns.block(authorization, params.id ?? '', params.action ?? '', body)
        : noAdmin(),
  ),
  route('PUT', '/admin/v1/campaign-limit', ({ admin, authorization, body }) =>
    admin ? admin.campaigns.setLimit(authorization, body) : noAdmin(),
  ),
  route('GET', '/admin/v1/campaign-brands', ({ admin, authorization, query }) =>
    admin ? admin.campaigns.listBrands(authorization, query) : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/campaign-brands/{id}/{action}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.campaigns.decideBrand(authorization, params.id ?? '', params.action ?? '', body)
        : noAdmin(),
  ),
  // ── Events (R15 Part B, proposed) ──
  route('GET', '/admin/v1/events', ({ admin, authorization, query }) =>
    admin ? admin.events.list(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/events', ({ admin, authorization, body }) =>
    admin ? admin.events.create(authorization, body) : noAdmin(),
  ),
  route('GET', '/admin/v1/events/{id}', ({ admin, authorization, params }) =>
    admin ? admin.events.get(authorization, params.id ?? '') : noAdmin(),
  ),
  route('GET', '/admin/v1/events/{id}/check-ins', ({ admin, authorization, params, query }) =>
    admin ? admin.events.checkIns(authorization, params.id ?? '', query) : noAdmin(),
  ),
  route('POST', '/admin/v1/events/{id}/{action}', ({ admin, authorization, params, body }) =>
    admin ? admin.events.act(authorization, params.id ?? '', params.action ?? '', body) : noAdmin(),
  ),
  route('GET', '/admin/v1/event-organisers', ({ admin, authorization, query }) =>
    admin ? admin.events.organisers(authorization, query) : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/event-organisers/{id}/{action}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.events.setTrust(authorization, params.id ?? '', params.action ?? '', body)
        : noAdmin(),
  ),
  route('GET', '/admin/v1/early-payouts', ({ admin, authorization, query }) =>
    admin ? admin.events.earlyPayouts(authorization, query) : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/early-payouts/{id}/{action}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.events.decideEarly(authorization, params.id ?? '', params.action ?? '', body)
        : noAdmin(),
  ),
  route('PUT', '/admin/v1/event-reserve', ({ admin, authorization, body }) =>
    admin ? admin.events.setReserve(authorization, body) : noAdmin(),
  ),
  route('GET', '/admin/v1/airdrops', ({ admin, authorization, query }) =>
    admin ? admin.growth.listAirdrops(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/airdrops', ({ admin, authorization, body }) =>
    admin ? admin.growth.proposeAirdrop(authorization, body) : noAdmin(),
  ),
  route('GET', '/admin/v1/airdrops/{id}', ({ admin, authorization, params }) =>
    admin ? admin.growth.getAirdrop(authorization, params.id ?? '') : noAdmin(),
  ),
  route('POST', '/admin/v1/airdrops/{id}/{decision}', ({ admin, authorization, params, body }) =>
    admin
      ? admin.growth.decideAirdrop(authorization, params.id ?? '', params.decision ?? '', body)
      : noAdmin(),
  ),
  route('GET', '/admin/v1/earners', ({ admin, authorization, query }) =>
    admin ? admin.earner.list(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/earners/{id}', ({ admin, authorization, params }) =>
    admin ? admin.earner.get(authorization, params.id ?? '') : noAdmin(),
  ),
  route('POST', '/admin/v1/earners/{id}/fraud-reset', ({ admin, authorization, params, body }) =>
    admin ? admin.earner.fraudReset(authorization, params.id ?? '', body) : noAdmin(),
  ),
  // R3 memberships (proposed). Specific paths before `{id}`.
  route('GET', '/v1/stores/{slug}/tiers', ({ memberships, authorization, params }) =>
    memberships ? memberships.storeTiers(authorization, params.slug ?? '') : noMemberships(),
  ),
  route('GET', '/v1/stores/{slug}/membership', ({ memberships, authorization, params }) =>
    memberships ? memberships.storeMembership(authorization, params.slug ?? '') : noMemberships(),
  ),
  route('GET', '/v1/me/store/tiers', ({ memberships, authorization }) =>
    memberships ? memberships.myTiers(authorization) : noMemberships(),
  ),
  route('POST', '/v1/me/store/tiers', ({ memberships, authorization, body }) =>
    memberships ? memberships.createTier(authorization, body) : noMemberships(),
  ),
  route('PUT', '/v1/me/store/tiers/order', ({ memberships, authorization, body }) =>
    memberships ? memberships.reorderTiers(authorization, body as never) : noMemberships(),
  ),
  route('PATCH', '/v1/me/store/tiers/{id}', ({ memberships, authorization, params, body }) =>
    memberships ? memberships.updateTier(authorization, params.id ?? '', body) : noMemberships(),
  ),
  route(
    'POST',
    '/v1/me/store/tiers/{id}/archive',
    ({ memberships, authorization, params, body }) =>
      memberships
        ? memberships.archiveTier(authorization, params.id ?? '', body as never)
        : noMemberships(),
  ),
  route(
    'POST',
    '/v1/tiers/{id}/subscribe',
    ({ memberships, authorization, params, body, headers, flags }) =>
      memberships
        ? memberships.subscribe(
            authorization,
            params.id ?? '',
            body as never,
            headers['idempotency-key'],
            {
              checkoutDisabled: flags.checkoutDisabled,
              rateLimited: flags.rateLimited,
            },
          )
        : noMemberships(),
  ),
  route('GET', '/v1/me/subscriptions', ({ memberships, authorization, query }) =>
    memberships ? pageOf(memberships.list(authorization), query) : noMemberships(),
  ),
  route('GET', '/v1/me/subscriptions/alerts', ({ memberships, authorization, query }) =>
    memberships ? pageOf(memberships.alerts(authorization), query) : noMemberships(),
  ),
  route('GET', '/v1/me/subscriptions/{id}', ({ memberships, authorization, params }) =>
    memberships ? memberships.get(authorization, params.id ?? '') : noMemberships(),
  ),
  route('POST', '/v1/me/subscriptions/{id}/cancel', ({ memberships, authorization, params }) =>
    memberships ? memberships.cancel(authorization, params.id ?? '') : noMemberships(),
  ),
  route('POST', '/v1/me/subscriptions/{id}/resume', ({ memberships, authorization, params }) =>
    memberships ? memberships.resume(authorization, params.id ?? '') : noMemberships(),
  ),
  route(
    'GET',
    '/v1/me/subscriptions/{id}/change-tier-preview',
    ({ memberships, authorization, params, query }) =>
      memberships
        ? memberships.changePreview(authorization, params.id ?? '', query.get('tierId') ?? '')
        : noMemberships(),
  ),
  route(
    'POST',
    '/v1/me/subscriptions/{id}/change-tier',
    ({ memberships, authorization, params, body, headers }) =>
      memberships
        ? memberships.changeTier(
            authorization,
            params.id ?? '',
            body as never,
            headers['idempotency-key'],
          )
        : noMemberships(),
  ),
  route(
    'POST',
    '/v1/me/subscriptions/{id}/pay',
    ({ memberships, authorization, params, headers }) =>
      memberships
        ? memberships.payNow(authorization, params.id ?? '', headers['idempotency-key'])
        : noMemberships(),
  ),
  route(
    'POST',
    '/v1/me/subscriptions/{id}/update-card',
    ({ memberships, authorization, params }) =>
      memberships ? memberships.updateCard(authorization, params.id ?? '') : noMemberships(),
  ),
  route(
    'GET',
    '/v1/me/subscriptions/{id}/invoices',
    ({ memberships, authorization, params, query }) =>
      memberships
        ? pageOf(memberships.invoices(authorization, params.id ?? ''), query)
        : noMemberships(),
  ),
  route(
    'GET',
    '/v1/me/subscriptions/{id}/cycles',
    ({ memberships, authorization, params, query }) =>
      memberships
        ? pageOf(memberships.cycles(authorization, params.id ?? ''), query)
        : noMemberships(),
  ),
  route('GET', '/v1/me/store/subscribers/summary', ({ memberships, authorization }) =>
    memberships ? memberships.subscriberSummary(authorization) : noMemberships(),
  ),
  route('GET', '/v1/me/store/subscribers', ({ memberships, authorization, query }) =>
    memberships
      ? pageOf(
          memberships.subscribers(
            authorization,
            query.get('status') ?? undefined,
            query.get('tierId') ?? undefined,
          ),
          query,
        )
      : noMemberships(),
  ),
  route('PATCH', '/v1/me/store/membership-settings', ({ memberships, authorization, body }) =>
    memberships ? memberships.updateSettings(authorization, body as never) : noMemberships(),
  ),

  // R3 Part B: posts and drip (proposed). Specific paths before `{id}`.
  route('GET', '/v1/me/store/posts', ({ memberships, authorization, query }) =>
    memberships?.content
      ? pageOf(memberships.content.myPosts(authorization, query.get('state')), query)
      : noMemberships(),
  ),
  route('POST', '/v1/me/store/posts', ({ memberships, authorization, body }) =>
    memberships?.content ? memberships.content.createPost(authorization, body) : noMemberships(),
  ),
  route('GET', '/v1/me/store/posts/{id}', ({ memberships, authorization, params }) =>
    memberships?.content
      ? memberships.content.myPost(authorization, params.id ?? '')
      : noMemberships(),
  ),
  route('PATCH', '/v1/me/store/posts/{id}', ({ memberships, authorization, params, body }) =>
    memberships?.content
      ? memberships.content.updatePost(authorization, params.id ?? '', body)
      : noMemberships(),
  ),
  route('DELETE', '/v1/me/store/posts/{id}', ({ memberships, authorization, params }) =>
    memberships?.content
      ? memberships.content.deletePost(authorization, params.id ?? '')
      : noMemberships(),
  ),
  route('POST', '/v1/me/store/posts/{id}/publish', ({ memberships, authorization, params }) =>
    memberships?.content
      ? memberships.content.publishPost(authorization, params.id ?? '')
      : noMemberships(),
  ),
  route(
    'GET',
    '/v1/me/store/posts/{id}/preview',
    ({ memberships, authorization, params, query }) =>
      memberships?.content
        ? memberships.content.previewPost(
            authorization,
            params.id ?? '',
            query.get('as'),
            query.get('memberDay'),
          )
        : noMemberships(),
  ),
  route(
    'POST',
    '/v1/me/store/posts/{id}/attachments',
    ({ memberships, authorization, params, body }) =>
      memberships?.content
        ? memberships.content.startAttachment(authorization, params.id ?? '', body)
        : noMemberships(),
  ),
  route('GET', '/v1/stores/{slug}/posts', ({ memberships, authorization, params, query }) =>
    memberships?.content
      ? pageOf(memberships.content.storePosts(authorization, params.slug ?? ''), query)
      : noMemberships(),
  ),
  route(
    'GET',
    '/v1/posts/{id}/attachments/{attachmentId}/access',
    ({ memberships, authorization, params }) =>
      memberships?.content
        ? memberships.content.attachmentAccess(
            authorization,
            params.id ?? '',
            params.attachmentId ?? '',
          )
        : noMemberships(),
  ),
  route('GET', '/v1/posts/{id}', ({ memberships, authorization, params }) =>
    memberships?.content
      ? memberships.content.getPost(authorization, params.id ?? '')
      : noMemberships(),
  ),

  // R3 Part B: broadcast (proposed, flag `broadcast`).
  route('GET', '/v1/me/store/broadcasts/audience', ({ memberships, authorization, query }) =>
    memberships?.content
      ? memberships.content.audience(authorization, query.get('minTierId'))
      : noMemberships(),
  ),
  route('GET', '/v1/me/store/broadcasts', ({ memberships, authorization, query }) =>
    memberships?.content
      ? pageOf(memberships.content.myBroadcasts(authorization), query)
      : noMemberships(),
  ),
  route('POST', '/v1/me/store/broadcasts', ({ memberships, authorization, body, headers }) =>
    memberships?.content
      ? memberships.content.sendBroadcast(authorization, body, headers['idempotency-key'])
      : noMemberships(),
  ),
  route('GET', '/v1/me/channels', ({ memberships, authorization, query }) =>
    memberships?.content
      ? pageOf(memberships.content.channels(authorization), query)
      : noMemberships(),
  ),
  route('GET', '/v1/channels/{slug}/messages', ({ memberships, authorization, params, query }) =>
    memberships?.content
      ? channelPage(memberships.content.channelMessages(authorization, params.slug ?? ''), query)
      : noMemberships(),
  ),
  route('POST', '/v1/channels/{slug}/read', ({ memberships, authorization, params, body }) =>
    memberships?.content
      ? memberships.content.markRead(authorization, params.slug ?? '', body)
      : noMemberships(),
  ),

  // R1: bundles (proposed). Buying one is POST /v1/orders with type bundle.
  route('GET', '/v1/products/{id}/bundles', ({ bundles, params }) =>
    bundles ? bundles.listWithProduct(params.id ?? '') : noR1(),
  ),
  route('GET', '/v1/stores/{slug}/bundles', ({ bundles, params }) =>
    bundles ? bundles.listForStore(params.slug ?? '') : noR1(),
  ),
  route(
    'GET',
    '/v1/stores/{storeSlug}/bundles/{bundleSlug}',
    ({ bundles, authorization, params }) =>
      bundles
        ? bundles.getPublic(authorization, params.storeSlug ?? '', params.bundleSlug ?? '')
        : noR1(),
  ),
  route('GET', '/v1/bundles/candidates', ({ bundles, authorization, query }) =>
    bundles ? bundles.candidates(authorization, query.get('q')) : noR1(),
  ),
  route('GET', '/v1/bundles', ({ bundles, authorization }) =>
    bundles ? bundles.listMine(authorization) : noR1(),
  ),
  route('POST', '/v1/bundles', ({ bundles, authorization, body }) =>
    bundles ? bundles.create(authorization, body as never) : noR1(),
  ),
  route('GET', '/v1/bundles/{id}', ({ bundles, authorization, params }) =>
    bundles ? bundles.get(authorization, params.id ?? '') : noR1(),
  ),
  route('PATCH', '/v1/bundles/{id}', ({ bundles, authorization, params, body }) =>
    bundles ? bundles.update(authorization, params.id ?? '', body as never) : noR1(),
  ),
  route('DELETE', '/v1/bundles/{id}', ({ bundles, authorization, params }) =>
    bundles ? bundles.remove(authorization, params.id ?? '') : noR1(),
  ),
  route('POST', '/v1/bundles/{id}/publish', ({ bundles, authorization, params }) =>
    bundles ? bundles.publish(authorization, params.id ?? '') : noR1(),
  ),
  route('POST', '/v1/bundles/{id}/unpublish', ({ bundles, authorization, params }) =>
    bundles ? bundles.unpublish(authorization, params.id ?? '') : noR1(),
  ),

  // Earnings and payouts (F7)
  route('GET', '/v1/earnings/summary', ({ earnings, authorization }) =>
    earnings ? earnings.summary(authorization) : noEarnings(),
  ),
  route('GET', '/v1/earnings/transactions', async ({ earnings, authorization, query }) => {
    if (!earnings) return noEarnings();
    const res = await earnings.transactions(authorization, query.get('type'));
    return res.status === 200 ? paginate(res.body as unknown[], query, 20) : res;
  }),
  // Referrals and ambassadors (R8, proposed)
  route('GET', '/v1/referrals/me', ({ referrals, authorization }) =>
    referrals ? referrals.getProgramme(authorization) : noReferrals(),
  ),
  route('PUT', '/v1/referrals/me/code', ({ referrals, authorization, body }) =>
    referrals ? referrals.setCode(authorization, body) : noReferrals(),
  ),
  route('GET', '/v1/referrals/codes/{code}', ({ referrals, params }) =>
    referrals ? referrals.lookup(params.code ?? '') : noReferrals(),
  ),
  route('POST', '/v1/referrals/attach', ({ referrals, authorization, body }) =>
    referrals ? referrals.attach(authorization, body) : noReferrals(),
  ),
  route('GET', '/v1/referrals/referred', ({ referrals, authorization, query }) =>
    referrals
      ? referrals.listReferred(authorization, {
          cursor: q(query, 'cursor'),
          limit: q(query, 'limit'),
        })
      : noReferrals(),
  ),
  route('GET', '/v1/referrals/referred/{id}', ({ referrals, authorization, params }) =>
    referrals ? referrals.getReferred(authorization, params.id ?? '') : noReferrals(),
  ),
  route('GET', '/v1/referrals/earnings', ({ referrals, authorization, query }) =>
    referrals
      ? referrals.listEarnings(authorization, {
          cursor: q(query, 'cursor'),
          limit: q(query, 'limit'),
          referredId: q(query, 'referredId'),
        })
      : noReferrals(),
  ),
  route('PATCH', '/v1/referrals/settings', ({ referrals, authorization, body }) =>
    referrals ? referrals.updateSettings(authorization, body) : noReferrals(),
  ),
  route('GET', '/v1/referrals/leaderboard', ({ referrals, authorization, query }) =>
    referrals
      ? referrals.leaderboard(authorization, {
          month: q(query, 'month'),
          cursor: q(query, 'cursor'),
          limit: q(query, 'limit'),
        })
      : noReferrals(),
  ),
  route('GET', '/v1/ambassador/me', ({ referrals, authorization }) =>
    referrals ? referrals.getAmbassador(authorization) : noReferrals(),
  ),
  route('GET', '/v1/ambassador/signups', ({ referrals, authorization, query }) =>
    referrals
      ? referrals.listSignups(authorization, {
          period: q(query, 'period'),
          cursor: q(query, 'cursor'),
          limit: q(query, 'limit'),
        })
      : noReferrals(),
  ),
  route('GET', '/v1/ambassador/periods', ({ referrals, authorization }) =>
    referrals ? referrals.listPeriods(authorization) : noReferrals(),
  ),
  route('GET', '/v1/ambassador/periods/{id}', ({ referrals, authorization, params }) =>
    referrals ? referrals.getPeriod(authorization, params.id ?? '') : noReferrals(),
  ),
  route(
    'POST',
    '/v1/ambassador/periods/{id}/statement',
    ({ referrals, authorization, params, body }) =>
      referrals ? referrals.createStatement(authorization, params.id ?? '', body) : noReferrals(),
  ),
  route('POST', '/v1/earnings/statements', ({ earnings, authorization, body }) =>
    earnings ? earnings.createStatement(authorization, body) : noEarnings(),
  ),
  route('GET', '/v1/banks', ({ earnings }) => (earnings ? earnings.banks() : noEarnings())),
  route('POST', '/v1/payout-account/resolve', ({ earnings, authorization, body }) =>
    earnings ? earnings.resolve(authorization, body) : noEarnings(),
  ),
  route('GET', '/v1/payout-account', ({ earnings, authorization }) =>
    earnings ? earnings.getAccount(authorization) : noEarnings(),
  ),
  route('PUT', '/v1/payout-account', ({ earnings, authorization, body, headers }) =>
    earnings ? earnings.putAccount(authorization, body, headers['x-step-up-token']) : noEarnings(),
  ),
  route('GET', '/v1/payouts', async ({ earnings, authorization, query }) => {
    if (!earnings) return noEarnings();
    const res = await earnings.payouts(authorization);
    return res.status === 200 ? paginate(res.body as unknown[], query, 20) : res;
  }),
  route('GET', '/v1/payouts/{id}', ({ earnings, authorization, params }) =>
    earnings ? earnings.payout(authorization, params.id ?? '') : noEarnings(),
  ),

  // Checkout (F6). Webhooks are backend-only: the mock's provider events go straight to
  // MockOrderServer.handleEvent, never through HTTP from the app.
  route('POST', '/v1/orders', ({ orders, authorization, body, headers, flags }) =>
    orders
      ? orders.createOrder(authorization, body, headers['idempotency-key'], flags)
      : noOrders(),
  ),
  route('GET', '/v1/orders', async ({ orders, authorization, query }) => {
    if (!orders) return noOrders();
    const res = await orders.listOrders(authorization, query.get('status'), {
      type: query.get('type'),
      state: query.get('state'),
    });
    return res.status === 200 ? paginate(res.body as unknown[], query, 20) : res;
  }),
  route('GET', '/v1/orders/{id}', ({ orders, authorization, params }) =>
    orders ? orders.getOrder(authorization, params.id ?? '') : noOrders(),
  ),
  route('POST', '/v1/orders/{id}/pay', ({ orders, authorization, params, body, headers, flags }) =>
    orders
      ? orders.pay(
          authorization,
          params.id ?? '',
          body.method as string | undefined,
          headers['idempotency-key'],
          flags,
        )
      : noOrders(),
  ),
  // Chat (owner's addition; proposed). Literal paths before /{id}.
  route('GET', '/v1/conversations', async ({ chat, authorization, query }) => {
    if (!chat) return noChat();
    const res = await chat.list(authorization, query.get('folder'));
    return res.status === 200 ? paginate(res.body as unknown[], query, 20) : res;
  }),
  route('POST', '/v1/conversations', ({ chat, authorization, body }) =>
    chat ? chat.open(authorization, body) : noChat(),
  ),
  route('GET', '/v1/conversations/unread-count', ({ chat, authorization }) =>
    chat ? chat.unreadCount(authorization) : noChat(),
  ),
  route('GET', '/v1/conversations/{id}', ({ chat, authorization, params }) =>
    chat ? chat.get(authorization, params.id ?? '') : noChat(),
  ),
  route('PATCH', '/v1/conversations/{id}', ({ chat, authorization, params, body }) =>
    chat ? chat.update(authorization, params.id ?? '', body) : noChat(),
  ),
  route('POST', '/v1/conversations/{id}/accept', ({ chat, authorization, params }) =>
    chat ? chat.accept(authorization, params.id ?? '') : noChat(),
  ),
  route('POST', '/v1/conversations/{id}/decline', ({ chat, authorization, params }) =>
    chat ? chat.decline(authorization, params.id ?? '') : noChat(),
  ),
  route('POST', '/v1/conversations/{id}/read', ({ chat, authorization, params, body }) =>
    chat ? chat.read(authorization, params.id ?? '', body.upToMessageId) : noChat(),
  ),
  route(
    'GET',
    '/v1/conversations/{id}/messages',
    async ({ chat, authorization, params, query }) => {
      if (!chat) return noChat();
      const res = await chat.messages(authorization, params.id ?? '', query.get('after'));
      return res.status === 200 ? paginate(res.body as unknown[], query, 30) : res;
    },
  ),
  route('POST', '/v1/conversations/{id}/messages', ({ chat, authorization, params, body }) =>
    chat ? chat.send(authorization, params.id ?? '', body) : noChat(),
  ),
  route('DELETE', '/v1/messages/{id}', ({ chat, authorization, params }) =>
    chat ? chat.unsend(authorization, params.id ?? '') : noChat(),
  ),
  route('POST', '/v1/chat/uploads', ({ chat, authorization, body }) =>
    chat ? chat.requestUpload(authorization, body) : noChat(),
  ),
  route('GET', '/v1/chat/settings', ({ chat, authorization }) =>
    chat ? chat.getSettings(authorization) : noChat(),
  ),
  route('PATCH', '/v1/chat/settings', ({ chat, authorization, body }) =>
    chat ? chat.updateSettings(authorization, body) : noChat(),
  ),
  route('GET', '/v1/blocks', async ({ chat, authorization, query }) => {
    if (!chat) return noChat();
    const res = await chat.listBlocks(authorization);
    return res.status === 200 ? paginate(res.body as unknown[], query, 50) : res;
  }),
  route('POST', '/v1/blocks', ({ chat, authorization, body }) =>
    chat ? chat.block(authorization, body) : noChat(),
  ),
  route('DELETE', '/v1/blocks/{userId}', ({ chat, authorization, params }) =>
    chat ? chat.unblock(authorization, params.userId ?? '') : noChat(),
  ),

  // Notifications (F9). Literal paths before /{id}.
  route('GET', '/v1/notifications', async ({ notifications, authorization, query }) => {
    if (!notifications) return noNotifications();
    const res = await notifications.list(authorization);
    return res.status === 200 ? paginate(res.body as unknown[], query, 20) : res;
  }),
  route('GET', '/v1/notifications/unread-count', ({ notifications, authorization }) =>
    notifications ? notifications.unreadCount(authorization) : noNotifications(),
  ),
  route('POST', '/v1/notifications/read-all', ({ notifications, authorization }) =>
    notifications ? notifications.markAllRead(authorization) : noNotifications(),
  ),
  route('POST', '/v1/notifications/{id}/read', ({ notifications, authorization, params }) =>
    notifications ? notifications.markRead(authorization, params.id ?? '') : noNotifications(),
  ),
  route('POST', '/v1/devices', ({ notifications, authorization, body }) =>
    notifications ? notifications.registerDevice(authorization, body) : noNotifications(),
  ),
  route('DELETE', '/v1/devices/{id}', ({ notifications, authorization, params }) =>
    notifications ? notifications.removeDevice(authorization, params.id ?? '') : noNotifications(),
  ),
  route('GET', '/v1/notification-preferences', ({ notifications, authorization }) =>
    notifications ? notifications.getPreferences(authorization) : noNotifications(),
  ),
  route('PATCH', '/v1/notification-preferences', ({ notifications, authorization, body }) =>
    notifications ? notifications.updatePreferences(authorization, body) : noNotifications(),
  ),

  // Refunds and disputes (F8)
  route(
    'GET',
    '/v1/orders/{id}/refund-eligibility',
    ({ disputes, authorization, params, query }) =>
      disputes
        ? disputes.eligibility(authorization, params.id ?? '', query.get('reason'))
        : noDisputes(),
  ),
  route(
    'POST',
    '/v1/orders/{id}/refund-request',
    ({ disputes, authorization, params, body, headers }) =>
      disputes
        ? disputes.createRequest(authorization, params.id ?? '', body, headers['idempotency-key'])
        : noDisputes(),
  ),
  route('GET', '/v1/disputes', async ({ disputes, authorization, query }) => {
    if (!disputes) return noDisputes();
    const res = await disputes.list(authorization, query.get('role'), query.get('status'));
    if (res.status !== 200) return res;
    const { data, needsAttention } = res.body as { data: unknown[]; needsAttention: number };
    const page = paginate(data, query, 20);
    return page.status === 200
      ? ok({ ...(page.body as Record<string, unknown>), needsAttention })
      : page;
  }),
  route('GET', '/v1/disputes/{id}', ({ disputes, authorization, params }) =>
    disputes ? disputes.get(authorization, params.id ?? '') : noDisputes(),
  ),
  route('GET', '/v1/disputes/{id}/evidence', ({ disputes, authorization, params }) =>
    disputes ? disputes.listEvidence(authorization, params.id ?? '') : noDisputes(),
  ),
  route('POST', '/v1/disputes/{id}/evidence', ({ disputes, authorization, params, body }) =>
    disputes ? disputes.addNote(authorization, params.id ?? '', body, true) : noDisputes(),
  ),
  route('POST', '/v1/disputes/{id}/notes', ({ disputes, authorization, params, body }) =>
    disputes ? disputes.addNote(authorization, params.id ?? '', body, false) : noDisputes(),
  ),
  route('POST', '/v1/disputes/{id}/respond', ({ disputes, authorization, params, body }) =>
    disputes ? disputes.respond(authorization, params.id ?? '', body) : noDisputes(),
  ),
  route('POST', '/v1/disputes/{id}/escalate', ({ disputes, authorization, params, body }) =>
    disputes ? disputes.escalate(authorization, params.id ?? '', body) : noDisputes(),
  ),
  route('POST', '/v1/disputes/{id}/cancel', ({ disputes, authorization, params }) =>
    disputes ? disputes.cancel(authorization, params.id ?? '') : noDisputes(),
  ),
  route('POST', '/v1/evidence/uploads', ({ disputes, authorization, body }) =>
    disputes ? disputes.requestEvidenceUpload(authorization, body) : noDisputes(),
  ),
  route('POST', '/v1/orders/{id}/receipt-email', ({ orders, authorization, params }) =>
    orders ? orders.resendReceipt(authorization, params.id ?? '') : noOrders(),
  ),

  // Stores (F2). The literal paths come before /v1/stores/{slug}.
  route('POST', '/v1/stores', ({ stores, authorization, body }) =>
    stores.createStore(authorization, body as never),
  ),
  route('PATCH', '/v1/stores', ({ stores, authorization, body }) =>
    stores.updateStore(authorization, body),
  ),
  route('GET', '/v1/me/store', ({ stores, authorization }) => stores.getMyStore(authorization)),
  route('POST', '/v1/me/store/uploads', ({ stores, authorization, body }) =>
    stores.requestUpload(authorization, body as never),
  ),
  route('GET', '/v1/slugs/availability', ({ stores, authorization, query }) =>
    stores.checkSlug(authorization, query.get('slug') ?? ''),
  ),
  route('GET', '/v1/stores/{slug}', ({ stores, authorization, params }) =>
    stores.getStore(authorization, params.slug ?? ''),
  ),
  route('POST', '/v1/stores/{id}/follow', ({ stores, authorization, params }) =>
    stores.follow(authorization, params.id ?? ''),
  ),
  route('DELETE', '/v1/stores/{id}/follow', ({ stores, authorization, params }) =>
    stores.unfollow(authorization, params.id ?? ''),
  ),

  // Feature flags for the app (F12, proposed). Without the admin mock: everything off.
  route('GET', '/v1/flags', ({ admin }) =>
    admin ? admin.appFlags() : ok({ flags: {}, updatedAt: '2026-12-01T00:00:00Z' }),
  ),

  // Admin panel (F12). The admin server checks the role on every call.
  route('POST', '/admin/v1/auth/sign-in', ({ admin, body }) => admin?.signIn(body) ?? noAdmin()),
  route('POST', '/admin/v1/auth/two-step', ({ admin, body }) => admin?.twoStep(body) ?? noAdmin()),
  route('POST', '/admin/v1/auth/sign-out', ({ admin, authorization }) =>
    admin ? admin.signOut(authorization) : noAdmin(),
  ),
  route('GET', '/admin/v1/me', ({ admin, authorization }) =>
    admin ? admin.me(authorization) : noAdmin(),
  ),
  route('GET', '/admin/v1/search', ({ admin, authorization, query }) =>
    admin ? admin.search(authorization, query.get('q') ?? '') : noAdmin(),
  ),
  route('GET', '/admin/v1/users', ({ admin, authorization, query }) =>
    admin ? admin.listUsers(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/users/{id}', ({ admin, authorization, params }) =>
    admin ? admin.getUser(authorization, params.id ?? '') : noAdmin(),
  ),
  ...(['restrict', 'suspend', 'reinstate'] as const).map((action) =>
    route('POST', `/admin/v1/users/{id}/${action}`, ({ admin, authorization, params, body }) =>
      admin ? admin.userAction(authorization, params.id ?? '', action, body) : noAdmin(),
    ),
  ),
  route('POST', '/admin/v1/users/{id}/reveal', ({ admin, authorization, params, body }) =>
    admin ? admin.reveal(authorization, params.id ?? '', body) : noAdmin(),
  ),
  route('GET', '/admin/v1/flags', ({ admin, authorization }) =>
    admin ? admin.listFlags(authorization) : noAdmin(),
  ),
  route('PATCH', '/admin/v1/flags/{key}', ({ admin, authorization, params, body }) =>
    admin ? admin.updateFlag(authorization, params.key ?? '', body) : noAdmin(),
  ),
  route('GET', '/admin/v1/kill-switches', ({ admin, authorization }) =>
    admin ? admin.listKillSwitches(authorization) : noAdmin(),
  ),
  route('PUT', '/admin/v1/kill-switches/{key}', ({ admin, authorization, params, body }) =>
    admin ? admin.setKillSwitch(authorization, params.key ?? '', body) : noAdmin(),
  ),
  route('GET', '/admin/v1/audit-log', ({ admin, authorization, query }) =>
    admin ? admin.listAuditLog(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/exports', ({ admin, authorization, body }) =>
    admin ? admin.createExport(authorization, body) : noAdmin(),
  ),

  // Admin panel Part B (F12): moderation, reports, lists, name claims, disputes.
  route('GET', '/admin/v1/moderation', ({ admin, authorization, query }) =>
    admin ? admin.partB.listModeration(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/products/{id}/inventory', ({ admin, authorization, params }) =>
    admin ? admin.productInventory(authorization, params.id ?? '') : noAdmin(),
  ),
  route('GET', '/admin/v1/moderation/{id}', ({ admin, authorization, params }) =>
    admin ? admin.partB.getModerationItem(authorization, params.id ?? '') : noAdmin(),
  ),
  route('POST', '/admin/v1/moderation/{id}/approve', ({ admin, authorization, params, body }) =>
    admin
      ? admin.partB.decideListing(authorization, params.id ?? '', 'approve', body as never)
      : noAdmin(),
  ),
  route('POST', '/admin/v1/moderation/{id}/reject', ({ admin, authorization, params, body }) =>
    admin
      ? admin.partB.decideListing(authorization, params.id ?? '', 'reject', body as never)
      : noAdmin(),
  ),
  route('GET', '/admin/v1/tip-messages', ({ admin, authorization, query }) =>
    admin ? admin.partB.listTipMessages(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/tip-messages/{id}/{action}', ({ admin, authorization, params, body }) =>
    admin
      ? admin.partB.decideTipMessage(
          authorization,
          params.id ?? '',
          params.action ?? '',
          body as never,
        )
      : noAdmin(),
  ),
  route('GET', '/admin/v1/reports', ({ admin, authorization, query }) =>
    admin ? admin.partB.listReports(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/reports/{id}', ({ admin, authorization, params }) =>
    admin ? admin.partB.getReport(authorization, params.id ?? '') : noAdmin(),
  ),
  route('POST', '/admin/v1/reports/{id}/resolve', ({ admin, authorization, params, body }) =>
    admin ? admin.partB.resolveReport(authorization, params.id ?? '', body as never) : noAdmin(),
  ),
  route('GET', '/admin/v1/lists/prohibited-categories', ({ admin, authorization }) =>
    admin ? admin.partB.listProhibitedCategories(authorization) : noAdmin(),
  ),
  route('POST', '/admin/v1/lists/prohibited-categories', ({ admin, authorization, body }) =>
    admin ? admin.partB.addProhibitedCategory(authorization, body as never) : noAdmin(),
  ),
  route(
    'PATCH',
    '/admin/v1/lists/prohibited-categories/{id}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.partB.updateProhibitedCategory(authorization, params.id ?? '', body as never)
        : noAdmin(),
  ),
  route('GET', '/admin/v1/lists/keywords', ({ admin, authorization, query }) =>
    admin ? admin.partB.listKeywords(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/lists/keywords', ({ admin, authorization, body }) =>
    admin ? admin.partB.addKeyword(authorization, body as never) : noAdmin(),
  ),
  route('PATCH', '/admin/v1/lists/keywords/{id}', ({ admin, authorization, params, body }) =>
    admin ? admin.partB.updateKeyword(authorization, params.id ?? '', body as never) : noAdmin(),
  ),
  route('GET', '/admin/v1/lists/reserved-names', ({ admin, authorization, query }) =>
    admin ? admin.partB.listReservedNames(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/lists/reserved-names', ({ admin, authorization, body }) =>
    admin ? admin.partB.addReservedName(authorization, body as never) : noAdmin(),
  ),
  route(
    'DELETE',
    '/admin/v1/lists/reserved-names/{name}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.partB.removeReservedName(
            authorization,
            decodeURIComponent(params.name ?? ''),
            (body ?? {}) as never,
          )
        : noAdmin(),
  ),
  route('GET', '/admin/v1/name-claims', ({ admin, authorization, query }) =>
    admin ? admin.partB.listNameClaims(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/name-claims', ({ admin, authorization, body }) =>
    admin ? admin.partB.fileNameClaim(authorization, body as never) : noAdmin(),
  ),
  route('POST', '/admin/v1/name-claims/{id}/decide', ({ admin, authorization, params, body }) =>
    admin ? admin.partB.decideNameClaim(authorization, params.id ?? '', body as never) : noAdmin(),
  ),
  route('GET', '/admin/v1/disputes', ({ admin, authorization, query }) =>
    admin ? admin.partB.listDisputes(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/disputes/{id}', ({ admin, authorization, params }) =>
    admin ? admin.partB.getDispute(authorization, params.id ?? '') : noAdmin(),
  ),
  route('POST', '/admin/v1/disputes/{id}/notes', ({ admin, authorization, params, body }) =>
    admin ? admin.partB.addDisputeNote(authorization, params.id ?? '', body as never) : noAdmin(),
  ),
  // ── R7 student marketplace (proposed, `studentMarketplace`) ──
  route('GET', '/v1/campuses', ({ campus, query }) =>
    campus ? campus.listCampuses(query) : noCampus(),
  ),
  route('GET', '/v1/campuses/{campusId}', ({ campus, params }) =>
    campus ? campus.getCampus(params.campusId ?? '') : noCampus(),
  ),
  route('GET', '/v1/campuses/{campusId}/pickup-points', ({ campus, authorization, params }) =>
    campus ? campus.listPickupPoints(authorization, params.campusId ?? '') : noCampus(),
  ),
  route(
    'POST',
    '/v1/campuses/{campusId}/pickup-point-suggestions',
    ({ campus, authorization, params, body }) =>
      campus ? campus.suggestPickupPoint(authorization, params.campusId ?? '', body) : noCampus(),
  ),
  route('GET', '/v1/me/campus', ({ campus, authorization }) =>
    campus ? campus.getMyCampus(authorization) : noCampus(),
  ),
  route('PUT', '/v1/me/campus', ({ campus, authorization, body }) =>
    campus ? campus.setMyCampus(authorization, body) : noCampus(),
  ),
  route('GET', '/v1/me/student-verification', ({ campus, authorization }) =>
    campus ? campus.getVerification(authorization) : noCampus(),
  ),
  route('POST', '/v1/me/student-verification/email', ({ campus, authorization, body }) =>
    campus ? campus.startEmail(authorization, body) : noCampus(),
  ),
  route('POST', '/v1/me/student-verification/email/verify', ({ campus, authorization, body }) =>
    campus ? campus.verifyEmail(authorization, body) : noCampus(),
  ),
  route('POST', '/v1/me/student-verification/uploads', ({ campus, authorization, body }) =>
    campus ? campus.startUpload(authorization, body) : noCampus(),
  ),
  route('POST', '/v1/me/student-verification/id', ({ campus, authorization, body }) =>
    campus ? campus.submitId(authorization, body) : noCampus(),
  ),
  route('GET', '/v1/student-marketplace', ({ campus, authorization, query }) =>
    campus ? campus.marketplace(authorization, query) : noCampus(),
  ),
  route('GET', '/admin/v1/student-verifications', ({ admin, authorization, query }) =>
    admin ? admin.campus.list(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/student-verifications/{id}', ({ admin, authorization, params }) =>
    admin ? admin.campus.get(authorization, params.id ?? '') : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/student-verifications/{id}/documents/{documentId}/url',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.campus.documentUrl(authorization, params.id ?? '', params.documentId ?? '', body)
        : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/student-verifications/{id}/approve',
    ({ admin, authorization, params, body }) =>
      admin ? admin.campus.decide(authorization, params.id ?? '', 'approve', body) : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/student-verifications/{id}/reject',
    ({ admin, authorization, params, body }) =>
      admin ? admin.campus.decide(authorization, params.id ?? '', 'reject', body) : noAdmin(),
  ),
  route('GET', '/admin/v1/campuses', ({ admin, authorization, query }) =>
    admin ? admin.campus.listCampuses(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/campuses', ({ admin, authorization, body }) =>
    admin ? admin.campus.createCampus(authorization, body) : noAdmin(),
  ),
  route('GET', '/admin/v1/campuses/{id}', ({ admin, authorization, params }) =>
    admin ? admin.campus.getCampus(authorization, params.id ?? '') : noAdmin(),
  ),
  route('PATCH', '/admin/v1/campuses/{id}', ({ admin, authorization, params, body }) =>
    admin ? admin.campus.updateCampus(authorization, params.id ?? '', body) : noAdmin(),
  ),
  route('GET', '/admin/v1/kyc', ({ admin, authorization, query }) =>
    admin ? admin.kyc.list(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/kyc/{id}', ({ admin, authorization, params }) =>
    admin ? admin.kyc.get(authorization, params.id!) : noAdmin(),
  ),
  route('POST', '/admin/v1/kyc/{id}/approve', ({ admin, authorization, params, body }) =>
    admin ? admin.kyc.decide(authorization, params.id!, 'approve', body) : noAdmin(),
  ),
  route('POST', '/admin/v1/kyc/{id}/reject', ({ admin, authorization, params, body }) =>
    admin ? admin.kyc.decide(authorization, params.id!, 'reject', body) : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/kyc/{id}/documents/{documentId}/url',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.kyc.documentUrl(authorization, params.id!, params.documentId!, body)
        : noAdmin(),
  ),
  route('POST', '/admin/v1/kyc/{id}/reveal', ({ admin, authorization, params, body }) =>
    admin ? admin.kyc.reveal(authorization, params.id!, body) : noAdmin(),
  ),
  // Admin panel R8: referral reviews, ambassadors, monthly ambassador pay.
  route('GET', '/admin/v1/referral-reviews', ({ admin, authorization, query }) =>
    admin ? admin.partR8.listReviews(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/referral-reviews/{id}', ({ admin, authorization, params }) =>
    admin ? admin.partR8.getReview(authorization, params.id ?? '') : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/referral-reviews/{id}/decision',
    ({ admin, authorization, params, body }) =>
      admin ? admin.partR8.decideReview(authorization, params.id ?? '', body) : noAdmin(),
  ),
  route('GET', '/admin/v1/ambassadors', ({ admin, authorization, query }) =>
    admin ? admin.partR8.listAmbassadors(authorization, query) : noAdmin(),
  ),
  route('PUT', '/admin/v1/users/{id}/ambassador', ({ admin, authorization, params, body }) =>
    admin ? admin.partR8.setAmbassador(authorization, params.id ?? '', body) : noAdmin(),
  ),
  route('DELETE', '/admin/v1/users/{id}/ambassador', ({ admin, authorization, params, body }) =>
    admin ? admin.partR8.removeAmbassador(authorization, params.id ?? '', body) : noAdmin(),
  ),
  route('GET', '/admin/v1/ambassador-months/{month}', ({ admin, authorization, params }) =>
    admin ? admin.partR8.getMonth(authorization, params.month ?? '') : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/ambassador-months/{month}/approvals',
    ({ admin, authorization, params, body }) =>
      admin ? admin.partR8.approveMonth(authorization, params.month ?? '', body) : noAdmin(),
  ),
  route('GET', '/admin/v1/ambassador-campuses', ({ admin, authorization }) =>
    admin ? admin.partR8.campuses(authorization) : noAdmin(),
  ),
  // Admin panel Part C (F12): payouts, ledger, adjustments, featured, metrics, admin users.
  route('GET', '/admin/v1/payouts', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.listPayouts(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/payouts/{id}', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.getPayout(authorization, params.id ?? '') : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/payouts/{id}/{action}',
    ({ admin, authorization, params, query, body }) =>
      admin
        ? admin.partC.payoutAction(
            authorization,
            params.id ?? '',
            params.action ?? '',
            body as never,
          )
        : noAdmin(),
  ),
  route('GET', '/admin/v1/ledger/accounts', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.ledgerAccounts(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/ledger/entries', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.ledgerEntries(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/ledger/entries/{id}', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.ledgerEntry(authorization, params.id ?? '') : noAdmin(),
  ),
  route('GET', '/admin/v1/adjustments', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.listAdjustments(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/adjustments', ({ admin, authorization, params, query, body }) =>
    admin
      ? admin.partC.proposeAdjustment(authorization, (body ?? {}) as Record<string, unknown>)
      : noAdmin(),
  ),
  route('GET', '/admin/v1/adjustments/{id}', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.getAdjustment(authorization, params.id ?? '') : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/adjustments/{id}/{decision}',
    ({ admin, authorization, params, query, body }) =>
      admin
        ? admin.partC.decideAdjustment(
            authorization,
            params.id ?? '',
            params.decision ?? '',
            body as never,
          )
        : noAdmin(),
  ),
  route('GET', '/admin/v1/featured', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.listFeatured(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/featured', ({ admin, authorization, params, query, body }) =>
    admin
      ? admin.partC.createFeatured(authorization, (body ?? {}) as Record<string, unknown>)
      : noAdmin(),
  ),
  route('DELETE', '/admin/v1/featured/{id}', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.removeFeatured(authorization, params.id ?? '', body as never) : noAdmin(),
  ),
  // R10 (proposed): collections, feed weights and preview, leaderboard exclusions.
  route('GET', '/admin/v1/collections', ({ admin, authorization, query }) =>
    admin ? admin.discovery.listCollections(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/collections', ({ admin, authorization, body }) =>
    admin
      ? admin.discovery.createCollection(authorization, (body ?? {}) as Record<string, unknown>)
      : noAdmin(),
  ),
  route('GET', '/admin/v1/collections/{id}', ({ admin, authorization, params }) =>
    admin ? admin.discovery.getCollection(authorization, params.id ?? '') : noAdmin(),
  ),
  route('PATCH', '/admin/v1/collections/{id}', ({ admin, authorization, params, body }) =>
    admin
      ? admin.discovery.updateCollection(
          authorization,
          params.id ?? '',
          (body ?? {}) as Record<string, unknown>,
        )
      : noAdmin(),
  ),
  route('POST', '/admin/v1/collections/{id}/{action}', ({ admin, authorization, params, body }) =>
    admin
      ? admin.discovery.collectionAction(
          authorization,
          params.id ?? '',
          params.action ?? '',
          (body ?? {}) as Record<string, unknown>,
        )
      : noAdmin(),
  ),
  route('GET', '/admin/v1/feed/weights', ({ admin, authorization }) =>
    admin ? admin.discovery.getWeights(authorization) : noAdmin(),
  ),
  route('PUT', '/admin/v1/feed/weights', ({ admin, authorization, body }) =>
    admin
      ? admin.discovery.updateWeights(authorization, (body ?? {}) as Record<string, unknown>)
      : noAdmin(),
  ),
  route('GET', '/admin/v1/feed/preview', ({ admin, authorization, query }) =>
    admin ? admin.discovery.preview(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/leaderboards/exclusions', ({ admin, authorization, query }) =>
    admin ? admin.discovery.listExclusions(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/leaderboards/exclusions', ({ admin, authorization, body }) =>
    admin
      ? admin.discovery.createExclusion(authorization, (body ?? {}) as Record<string, unknown>)
      : noAdmin(),
  ),
  route(
    'DELETE',
    '/admin/v1/leaderboards/exclusions/{id}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.discovery.removeExclusion(
            authorization,
            params.id ?? '',
            (body ?? {}) as Record<string, unknown>,
          )
        : noAdmin(),
  ),
  route('GET', '/admin/v1/metrics', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.metrics(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/admin-users', ({ admin, authorization, params, query, body }) =>
    admin ? admin.partC.listAdminAccounts(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/admin-users', ({ admin, authorization, params, query, body }) =>
    admin
      ? admin.partC.createAdminAccount(authorization, (body ?? {}) as Record<string, unknown>)
      : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/admin-users/{id}/role',
    ({ admin, authorization, params, query, body }) =>
      admin
        ? admin.partC.changeAdminRole(
            authorization,
            params.id ?? '',
            (body ?? {}) as Record<string, unknown>,
          )
        : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/admin-users/{id}/{action}',
    ({ admin, authorization, params, query, body }) =>
      admin
        ? admin.partC.adminAccountAction(
            authorization,
            params.id ?? '',
            params.action ?? '',
            body as never,
          )
        : noAdmin(),
  ),
  // ── R2 imports by CSV (proposed) ──────────────────────────────────────────
  route('GET', '/v1/imports/sources', ({ imports, authorization, query }) =>
    imports ? imports.sources(authorization, query.get('kind') as never) : noImports(),
  ),
  route('GET', '/v1/imports/templates/{kind}', ({ imports, authorization, params }) =>
    imports ? imports.template(authorization, params.kind as never) : noImports(),
  ),
  route('GET', '/v1/imports/consent-text', ({ imports, authorization, query }) =>
    imports ? imports.getConsentText(authorization, query.get('purpose') as never) : noImports(),
  ),
  route('POST', '/v1/imports/consents', ({ imports, authorization, body }) =>
    imports ? imports.recordConsent(authorization, body as never) : noImports(),
  ),
  route('POST', '/v1/imports/uploads', ({ imports, authorization, body }) =>
    imports ? imports.requestUpload(authorization, body as never) : noImports(),
  ),
  route('GET', '/v1/imports', ({ imports, authorization, query }) =>
    imports ? imports.list(authorization, (all) => paginate(all, query, 20)) : noImports(),
  ),
  route('POST', '/v1/imports', ({ imports, authorization, body, headers }) =>
    imports ? imports.start(authorization, body as never, headers['idempotency-key']) : noImports(),
  ),
  route('GET', '/v1/imports/{id}', ({ imports, authorization, params }) =>
    imports ? imports.get(authorization, params.id ?? '') : noImports(),
  ),
  route('GET', '/v1/imports/{id}/preview', ({ imports, authorization, params }) =>
    imports ? imports.getPreview(authorization, params.id ?? '') : noImports(),
  ),
  route('PUT', '/v1/imports/{id}/mapping', ({ imports, authorization, params, body }) =>
    imports ? imports.saveMapping(authorization, params.id ?? '', body as never) : noImports(),
  ),
  route('POST', '/v1/imports/{id}/confirm', ({ imports, authorization, params, body, headers }) =>
    imports
      ? imports.confirm(
          authorization,
          params.id ?? '',
          body.expectedVersion as number,
          headers['idempotency-key'],
        )
      : noImports(),
  ),
  route('POST', '/v1/imports/{id}/cancel', ({ imports, authorization, params }) =>
    imports ? imports.cancel(authorization, params.id ?? '') : noImports(),
  ),
  route('GET', '/v1/imports/{id}/rows', ({ imports, authorization, params, query }) =>
    imports
      ? imports.rows(authorization, params.id ?? '', query.get('outcome'), (all) =>
          paginate(all, query, 50, 100),
        )
      : noImports(),
  ),
  route('POST', '/v1/imports/{id}/report-link', ({ imports, authorization, params }) =>
    imports ? imports.reportLink(authorization, params.id ?? '') : noImports(),
  ),
  route('GET', '/v1/imports/{id}/todo', ({ imports, authorization, params, query }) =>
    imports
      ? imports.todo(authorization, params.id ?? '', (all) => paginate(all, query, 50, 100))
      : noImports(),
  ),
  route('POST', '/v1/imports/{id}/drafts/bulk', ({ imports, authorization, params, body }) =>
    imports ? imports.bulkUpdate(authorization, params.id ?? '', body as never) : noImports(),
  ),
  route('POST', '/v1/imports/{id}/publish', ({ imports, authorization, params, body, headers }) =>
    imports
      ? imports.publish(authorization, params.id ?? '', body, headers['idempotency-key'])
      : noImports(),
  ),
  route('GET', '/v1/imports/{id}/invite', ({ imports, authorization, params }) =>
    imports ? imports.getInvite(authorization, params.id ?? '') : noImports(),
  ),
  route('POST', '/v1/imports/{id}/invite', ({ imports, authorization, params, body, headers }) =>
    imports
      ? imports.sendInvite(
          authorization,
          params.id ?? '',
          body as never,
          headers['idempotency-key'],
        )
      : noImports(),
  ),
  route('DELETE', '/v1/imports/{id}/contacts', ({ imports, authorization, params }) =>
    imports ? imports.deleteContacts(authorization, params.id ?? '') : noImports(),
  ),
  route('POST', '/v1/unsubscribe/{token}', ({ imports, params }) =>
    imports ? imports.unsubscribe(params.token ?? '') : noImports(),
  ),
  route('GET', '/admin/v1/imports', ({ admin, authorization, query }) =>
    admin ? admin.listImports(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/imports/{id}', ({ admin, authorization, params }) =>
    admin ? admin.getImport(authorization, params.id ?? '') : noAdmin(),
  ),
  route('POST', '/admin/v1/imports/{id}/cancel', ({ admin, authorization, params, body }) =>
    admin ? admin.cancelImport(authorization, params.id ?? '', body as never) : noAdmin(),
  ),
  route('GET', '/admin/v1/users/{id}/memberships', ({ admin, authorization, params }) =>
    admin ? admin.getUserMemberships(authorization, params.id ?? '') : noAdmin(),
  ),
  route('GET', '/admin/v1/subscriptions/{id}', ({ admin, authorization, params }) =>
    admin ? admin.getSubscription(authorization, params.id ?? '') : noAdmin(),
  ),
  // R5 Part B: physical orders, couriers, WhatsApp log (proposed).
  route('GET', '/admin/v1/physical-orders', ({ admin, authorization, query }) =>
    admin ? admin.physical.list(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/physical-orders/{id}', ({ admin, authorization, params }) =>
    admin ? admin.physical.get(authorization, params.id ?? '') : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/physical-orders/{id}/{action}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.physical.act(authorization, params.id ?? '', params.action ?? '', body as never)
        : noAdmin(),
  ),
  // R9 Part B: service orders and their escrow (proposed).
  route('GET', '/admin/v1/service-orders', ({ admin, authorization, query }) =>
    admin ? admin.services.list(authorization, query) : noAdmin(),
  ),
  route('GET', '/admin/v1/service-orders/{id}', ({ admin, authorization, params }) =>
    admin ? admin.services.get(authorization, params.id ?? '') : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/service-orders/{id}/files/{fileId}/access',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.services.openFile(
            authorization,
            params.id ?? '',
            params.fileId ?? '',
            body as never,
          )
        : noAdmin(),
  ),
  route(
    'POST',
    '/admin/v1/service-orders/{id}/{action}',
    ({ admin, authorization, params, body }) =>
      admin
        ? admin.services.act(authorization, params.id ?? '', params.action ?? '', body as never)
        : noAdmin(),
  ),
  route('GET', '/admin/v1/couriers', ({ admin, authorization }) =>
    admin ? admin.physical.couriers(authorization) : noAdmin(),
  ),
  route('GET', '/admin/v1/whatsapp-messages', ({ admin, authorization, query }) =>
    admin ? admin.physical.whatsapp(authorization, query) : noAdmin(),
  ),
  route('POST', '/admin/v1/subscriptions/{id}/cancel', ({ admin, authorization, params, body }) =>
    admin ? admin.cancelSubscription(authorization, params.id ?? '', body as never) : noAdmin(),
  ),
  route('POST', '/admin/v1/disputes/{id}/decide', ({ admin, authorization, params, body }) =>
    admin ? admin.partB.decideDispute(authorization, params.id ?? '', body as never) : noAdmin(),
  ),
];

/**
 * Minimal URL parsing. React Native's built-in URL class does not fully implement
 * pathname/searchParams, so we don't rely on it.
 */
function parseUrl(url: string) {
  const withoutOrigin = url.replace(/^[a-z]+:\/\/[^/]+/i, '');
  const [pathname = '/', search = ''] = withoutOrigin.split('?');
  const query = new Map<string, string>();
  for (const pair of search.split('&')) {
    if (!pair) continue;
    const [key = '', value = ''] = pair.split('=');
    query.set(decodeURIComponent(key), decodeURIComponent(value.replace(/\+/g, ' ')));
  }
  return { pathname, query };
}

export type MockRequest = {
  method: string;
  url: string;
  body?: Record<string, unknown>;
  authorization?: string;
  /** Other request headers, lower-case names (Idempotency-Key). */
  headers?: Record<string, string>;
};

/** Finds the handler for a request and runs it. Unknown routes return 404 like the real API. */
export async function handleMockRequest(
  request: MockRequest,
  options: {
    server: MockAuthServer;
    stores: MockStoreServer;
    products: MockProductServer;
    library?: MockLibraryServer;
    orders?: MockOrderServer;
    earnings?: MockEarningsServer;
    disputes?: MockDisputeServer;
    notifications?: MockNotificationServer;
    chat?: MockChatServer;
    search?: MockSearchServer;
    analytics?: MockAnalyticsServer;
    admin?: MockAdminServer;
    compliance?: MockComplianceServer;
    tips?: MockTipServer;
    bundles?: MockBundleServer;
    imports?: MockImportServer;
    onboarding?: MockOnboardingServer;
    referrals?: MockReferralServer;
    memberships?: MockMembershipServer;
    physicalOrders?: MockPhysicalOrderServer;
    services?: MockServiceServer;
    campus?: MockCampusServer;
    discovery?: MockDiscoveryServer;
    earner?: MockEarnerServer;
    leaderboards?: MockLeaderboardServer;
    challenges?: MockChallengeServer;
    airdrops?: MockAirdropServer;
    reviews?: MockReviewServer;
    campaigns?: MockCampaignServer;
    events?: MockEventServer;
    scenario?: MockScenario;
    flags?: MockFlags;
  },
): Promise<MockResponse> {
  const { pathname, query } = parseUrl(request.url);
  // First, and with nothing else read: it answers while the rest is down.
  if (pathname === '/v1/app-status' && request.method === 'GET') {
    return appStatus(options.flags ?? {}, query.get('platform'), query.get('version'));
  }
  if (options.flags?.maintenance && pathname.startsWith('/v1/')) return MAINTENANCE;
  // R3: the real server renews on a schedule; the mock catches up before every request so
  // notifications, earnings and analytics already show what renewals did.
  await options.memberships?.tick();
  await options.physicalOrders?.tick();
  // R9: the escrow timers (automatic approval 72 h after delivery) run the same way.
  await options.services?.tick();
  // R12: after everything that can complete or refund a sale.
  await options.earner?.tick();
  await options.leaderboards?.tick();
  await options.challenges?.tick();
  await options.reviews?.tick();
  await options.campaigns?.tick();
  await options.events?.tick();
  for (const r of routes) {
    if (r.method !== request.method) continue;
    const match = r.pattern.exec(pathname);
    if (!match) continue;
    const params = Object.fromEntries(
      r.keys.map((key, i) => [key, decodeURIComponent(match[i + 1] ?? '')]),
    );
    return r.handler({
      params,
      query,
      scenario: options.scenario ?? 'default',
      body: request.body ?? {},
      authorization: request.authorization,
      flags: options.flags ?? { smsDown: false, rateLimited: false },
      server: options.server,
      stores: options.stores,
      products: options.products,
      library: options.library,
      orders: options.orders,
      earnings: options.earnings,
      disputes: options.disputes,
      notifications: options.notifications,
      chat: options.chat,
      search: options.search,
      analytics: options.analytics,
      admin: options.admin,
      compliance: options.compliance,
      tips: options.tips,
      bundles: options.bundles,
      imports: options.imports,
      onboarding: options.onboarding,
      referrals: options.referrals,
      memberships: options.memberships,
      services: options.services,
      physicalOrders: options.physicalOrders,
      campus: options.campus,
      discovery: options.discovery,
      earner: options.earner,
      leaderboards: options.leaderboards,
      challenges: options.challenges,
      airdrops: options.airdrops,
      reviews: options.reviews,
      campaigns: options.campaigns,
      events: options.events,
      headers: request.headers ?? {},
    });
  }
  return error(404, { code: 'NOT_FOUND', message: `No mock for ${request.method} ${pathname}` });
}

export function createMockServer(options: MockServerOptions) {
  return new MockAuthServer(options);
}
