import { ApiError, createApiClient, isApiError, type FetchLike } from '@nexa/api-contract';

import { secureStorage } from '@/lib/auth/secure-storage';
import { signOutLocally } from '@/lib/auth/sign-out';
import { config } from '@/lib/config';
import { readFlag } from '@/lib/flags';
import { configureEventQueue } from '@/lib/events/queue';
import { logger } from '@/lib/logger';
import {
  createMockFetch,
  createSearchBackend,
  MockAuthServer,
  MockAnalyticsServer,
  MockChatServer,
  MockDisputeServer,
  MockEarningsServer,
  MockLibraryServer,
  MockNotificationServer,
  MockOrderServer,
  MockProductServer,
  MockStoreServer,
  setMockLogger,
} from '@nexa/mocks';
import {
  filePersistence,
  secureStorePersistence,
  storesSecureStorePersistence,
} from '@/mocks/persistence';
import {
  networkDelayMs,
  OTHER_DEVICE_ID,
  THROTTLED_4G,
  useMockControl,
} from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';

if (config.useMocks) setMockLogger(logger);

/** The fake backend used in mock mode. Its state survives restarts (mock-only storage key). */
export const mockServer = config.useMocks
  ? new MockAuthServer({
      persistence: secureStorePersistence,
      accessTokenTtlSec: config.mockAccessTokenTtlSec,
    })
  : null;

/**
 * The fake stores (F2), products (F4) and search (F10) backends over the generated catalogue
 * (EXPO_PUBLIC_MOCK_CATALOGUE_SIZE products, same seed every run). Reset with `mockServer`.
 */
// `|| 0`: some tests mock the config without this key.
const catalogueSize = config.mockCatalogueSize || 0;
const searchBackend = mockServer
  ? createSearchBackend({
      auth: mockServer,
      catalogue: { products: catalogueSize, stores: Math.round(catalogueSize / 10) },
      storesPersistence: storesSecureStorePersistence,
      productsPersistence: filePersistence('nexa-mock-products-v1.json'),
      products: {
        scanMs: config.mockDelayMs * 4,
        processMs: config.mockDelayMs * 6,
        rejectRate: () => (useMockControl.getState().filesRejected ? 1 : config.mockFileRejectRate),
      },
    })
  : null;

/** The fake stores backend (F2). Resets together with `mockServer`. */
export const mockStores: MockStoreServer | null = searchBackend?.stores ?? null;

/** The fake products backend (F4): uploads, scanning, publishing. */
export const mockProducts: MockProductServer | null = searchBackend?.products ?? null;

/** The fake search and discovery backend (F10). */
export const mockSearch = searchBackend?.search ?? null;

/** The fake library backend (F5): entitlements, signed URLs, devices, downloads, reports. */
export const mockLibrary =
  mockServer && mockStores && mockProducts
    ? new MockLibraryServer({
        auth: mockServer,
        stores: mockStores,
        products: mockProducts,
        persistence: filePersistence('nexa-mock-library-v1.json'),
        signedUrlTtlSec: () =>
          useMockControl.getState().shortSignedUrls ? 20 : config.mockSignedUrlTtlSec,
        stampMs: () => config.mockWatermarkMs,
      })
    : null;

/** The fake checkout backend (F6): orders, payments, provider events, fulfilment. */
export const mockOrders =
  mockServer && mockStores && mockProducts && mockLibrary
    ? new MockOrderServer({
        auth: mockServer,
        stores: mockStores,
        products: mockProducts,
        library: mockLibrary,
        persistence: filePersistence('nexa-mock-orders-v1.json'),
        transferConfirmMs: () =>
          (useMockControl.getState().fastTransfers ? 15 : config.mockTransferConfirmSec) * 1000,
      })
    : null;

/** The fake earnings and payouts backend (F7). Not a ledger: a pretend server. */
export const mockEarnings =
  mockServer && mockStores && mockOrders
    ? new MockEarningsServer({
        auth: mockServer,
        stores: mockStores,
        orders: mockOrders,
        persistence: filePersistence('nexa-mock-earnings-v1.json'),
      })
    : null;

/** The fake refunds and disputes backend (F8). Admin decisions come from Dev settings. */
export const mockDisputes =
  mockServer && mockStores && mockOrders && mockLibrary && mockEarnings
    ? new MockDisputeServer({
        auth: mockServer,
        stores: mockStores,
        orders: mockOrders,
        library: mockLibrary,
        earnings: mockEarnings,
        persistence: filePersistence('nexa-mock-disputes-v1.json'),
      })
    : null;

/** The fake chat backend (owner's addition): chats, requests, blocks, flags. */
export const mockChat =
  mockServer && mockStores
    ? new MockChatServer({
        auth: mockServer,
        stores: mockStores,
        orders: mockOrders ?? undefined,
        persistence: filePersistence('nexa-mock-chat-v1.json'),
      })
    : null;

/** The fake seller analytics backend and events intake (F11). Money from the earnings mock. */
export const mockAnalytics =
  mockServer && mockStores && mockProducts && mockEarnings
    ? new MockAnalyticsServer({
        auth: mockServer,
        stores: mockStores,
        products: mockProducts,
        earnings: mockEarnings,
        orders: mockOrders ?? undefined,
        persistence: filePersistence('nexa-mock-analytics-v1.json'),
      })
    : null;

mockSearch?.attachSales({
  orders: mockOrders ?? undefined,
  earnings: mockEarnings ?? undefined,
});

/** The fake notifications backend (F9): the event bus and worker. Pushes become local ones. */
export const mockNotifications = mockServer
  ? new MockNotificationServer({
      auth: mockServer,
      orders: mockOrders ?? undefined,
      earnings: mockEarnings ?? undefined,
      disputes: mockDisputes ?? undefined,
      chat: mockChat ?? undefined,
      persistence: filePersistence('nexa-mock-notifications-v1.json'),
      flagOn: (flag) => readFlag(flag),
    })
  : null;

const transport: FetchLike | undefined = mockServer
  ? createMockFetch({
      delayMs: config.mockDelayMs,
      failureRate: config.mockFailureRate,
      scenario: config.mockScenario,
      server: mockServer,
      stores: mockStores ?? undefined,
      products: mockProducts ?? undefined,
      library: mockLibrary ?? undefined,
      orders: mockOrders ?? undefined,
      earnings: mockEarnings ?? undefined,
      disputes: mockDisputes ?? undefined,
      notifications: mockNotifications ?? undefined,
      chat: mockChat ?? undefined,
      search: mockSearch ?? undefined,
      analytics: mockAnalytics ?? undefined,
      getDelayMs: () => {
        const control = useMockControl.getState();
        return control.throttle4g
          ? THROTTLED_4G.latencyMs
          : networkDelayMs(control.network, config.mockDelayMs);
      },
      getFlags: () => {
        const flags = useMockControl.getState();
        return { ...flags, deviceOverride: flags.actAsNewDevice ? OTHER_DEVICE_ID : null };
      },
    })
  : undefined;

/** Client for public endpoints (OTP, refresh, logout). Never attaches or refreshes tokens. */
export const publicApi = createApiClient({ baseUrl: config.apiUrl, fetch: transport });

/**
 * Exchanges the stored refresh token for a new pair.
 * Returns null when the server refuses (session over); throws on network errors so the
 * session survives being offline.
 */
export async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) return null;
  try {
    const tokens = await publicApi.refreshSession({
      refreshToken,
      deviceId: await secureStorage.getDeviceId(),
    });
    await useAuthStore.getState().setTokens(tokens);
    return tokens.accessToken;
  } catch (error) {
    if (isApiError(error) && (error.status === 401 || error.status === 400)) return null;
    throw error instanceof ApiError
      ? error
      : new ApiError(0, { code: 'NETWORK_ERROR', message: 'Network error' });
  }
}

/** The app's main API client: attaches the access token, refreshes once on 401, retries once. */
export const api = createApiClient({
  baseUrl: config.apiUrl,
  fetch: transport,
  auth: {
    getAccessToken: () => useAuthStore.getState().accessToken,
    refresh: refreshAccessToken,
    onSessionEnded: () => {
      if (useAuthStore.getState().status === 'signedIn') void signOutLocally('expired');
    },
  },
});

// F11: behaviour events go out through the main client (the token lets the server drop the
// seller's own visits).
configureEventQueue((batch) => api.sendEvents(batch));
