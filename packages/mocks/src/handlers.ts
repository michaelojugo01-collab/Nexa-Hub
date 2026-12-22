import type { ApiErrorBody } from '@nexa/api-contract';

import type { MockAdminServer } from './admin/server';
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
import { categories, discoverHomeEmpty } from './fixtures';

export type MockScenario = 'default' | 'empty';

export type MockResponse = { status: number; body: unknown };

export type MockFlags = {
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
  onboarding: MockOnboardingServer | undefined;
  referrals?: MockReferralServer | undefined;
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
const noOnboarding = () => error(404, { code: 'NOT_FOUND', message: 'No mock onboarding' });
const noCompliance = () => error(404, { code: 'NOT_FOUND', message: 'No mock compliance' });
const noAdmin = () => error(404, { code: 'NOT_FOUND', message: 'No mock admin' });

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
  route('POST', '/v1/events', async ({ analytics, authorization, body, onboarding }) => {
    await onboarding?.noteEvents(authorization, body.events);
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
  route('GET', '/v1/search/suggestions', ({ scenario, search, query, flags }) => {
    if (!search) return noSearch();
    if (flags.rateLimited) return rateLimited();
    if (scenario === 'empty') return ok({ data: [], nextCursor: null });
    return search.suggestions(query.get('q') ?? '');
  }),
  route('GET', '/v1/discover/categories', ({ query, scenario }) =>
    paginate(scenario === 'empty' ? [] : categories, query, 50),
  ),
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
      const all =
        scenario === 'empty' ? [] : await products.listed(storeSlug ?? undefined, !!storeSlug);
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
      const res = await products.getPublic(params.storeSlug ?? '', params.productSlug ?? '');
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
  route('GET', '/v1/sitemap', async ({ products, query, scenario }) =>
    paginate(scenario === 'empty' ? [] : await products.sitemapEntries(), query, 1000, 1000),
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
  route('POST', '/v1/reports', ({ library, chat, authorization, body }) => {
    // Chat reports carry a target (message, conversation or user); products don't.
    if (body.target) return chat ? chat.report(authorization, body) : noChat();
    return library ? library.createReport(authorization, body) : noLibrary();
  }),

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
    const res = await orders.listOrders(authorization, query.get('status'));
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
  route('GET', '/admin/v1/lists/keywords', ({ admin, authorization }) =>
    admin ? admin.partB.listKeywords(authorization) : noAdmin(),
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
  route('GET', '/admin/v1/campuses', ({ admin, authorization }) =>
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
    onboarding?: MockOnboardingServer;
    referrals?: MockReferralServer;
    scenario?: MockScenario;
    flags?: MockFlags;
  },
): Promise<MockResponse> {
  const { pathname, query } = parseUrl(request.url);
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
      onboarding: options.onboarding,
      referrals: options.referrals,
      headers: request.headers ?? {},
    });
  }
  return error(404, { code: 'NOT_FOUND', message: `No mock for ${request.method} ${pathname}` });
}

export function createMockServer(options: MockServerOptions) {
  return new MockAuthServer(options);
}
