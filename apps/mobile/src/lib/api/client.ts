import { ApiError, createApiClient, isApiError, type FetchLike } from '@nexa/api-contract';
import { CryptoDigestAlgorithm, digest } from 'expo-crypto';

import { secureStorage } from '@/lib/auth/secure-storage';
import { signOutLocally } from '@/lib/auth/sign-out';
import { withRealModules } from '@/lib/api/module-modes';
import { config } from '@/lib/config';
import { readFlag } from '@/lib/flags';
import { configureEventQueue } from '@/lib/events/queue';
import { logger } from '@/lib/logger';
import {
  createMockBackend,
  setMockLogger,
  setTicketHash,
  type MockAuthServer,
  type MockProductServer,
  type MockStoreServer,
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

import { noticeMaintenance } from './maintenance-transport';
import { refuseOffline } from './offline-transport';

if (config.useMocks) {
  setMockLogger(logger);
  // R15: phones have no Web Crypto, so the pretend server signs tickets with the phone's own hash.
  setTicketHash(
    async (bytes) =>
      new Uint8Array(await digest(CryptoDigestAlgorithm.SHA512, Uint8Array.from(bytes))),
  );
}

/**
 * Mock mode runs every pretend server in the app (`createMockBackend`, the same wiring the
 * shared local mock server uses). With EXPO_PUBLIC_MOCK_SERVER_URL set, the app talks to
 * `pnpm mock:server` over the network instead (F12: the phone and the admin panel share one
 * set of data); the in-process servers and their Dev settings tools are then off.
 */
// `|| 0`: some tests mock the config without this key.
const catalogueSize = config.mockCatalogueSize || 0;
const backend =
  config.useMocks && !config.mockServerUrl
    ? createMockBackend({
        authPersistence: secureStorePersistence,
        storesPersistence: storesSecureStorePersistence,
        persistence: (name) => filePersistence(name),
        accessTokenTtlSec: config.mockAccessTokenTtlSec,
        catalogueSize,
        // Fixture users start with their history in the inbox; tests start empty.
        seedInbox: process.env.NODE_ENV !== 'test',
        // R8 demo history (Adaeze's referrals, ambassadors Tolu and Halima); tests start empty.
        seedReferrals: process.env.NODE_ENV !== 'test',
        products: {
          scanMs: config.mockDelayMs * 4,
          processMs: config.mockDelayMs * 6,
          rejectRate: () =>
            useMockControl.getState().filesRejected ? 1 : config.mockFileRejectRate,
        },
        library: {
          signedUrlTtlSec: () =>
            useMockControl.getState().shortSignedUrls ? 20 : config.mockSignedUrlTtlSec,
          stampMs: () => config.mockWatermarkMs,
        },
        orders: {
          transferConfirmMs: () =>
            (useMockControl.getState().fastTransfers ? 15 : config.mockTransferConfirmSec) * 1000,
        },
        flagOn: (flag) => readFlag(flag),
        // R12: every mock login signs in on this one phone, so the device check is a Dev switch.
        linkSharedDevices: () => useMockControl.getState().linkSharedDevices,
        // R2: an import job takes a few seconds so its progress shows (tests: at once).
        importJobMs: process.env.NODE_ENV === 'test' ? 0 : config.mockDelayMs * 10,
      })
    : null;

/** The fake backend used in mock mode. Its state survives restarts (mock-only storage key). */
export const mockServer: MockAuthServer | null = backend?.auth ?? null;
/** The fake stores backend (F2). Resets together with `mockServer`. */
export const mockStores: MockStoreServer | null = backend?.stores ?? null;
/** The fake products backend (F4): uploads, scanning, publishing. */
export const mockProducts: MockProductServer | null = backend?.products ?? null;
/** The fake campus backend (R7): campuses, student checks, the student marketplace. */
export const mockCampus = backend?.campus ?? null;
/** The fake library backend (F5): entitlements, signed URLs, devices, downloads, reports. */
export const mockLibrary = backend?.library ?? null;
/** The fake checkout backend (F6): orders, payments, provider events, fulfilment. */
export const mockOrders = backend?.orders ?? null;
/** The fake earnings and payouts backend (F7). Not a ledger: a pretend server. */
export const mockEarnings = backend?.earnings ?? null;
/** The fake refunds and disputes backend (F8). */
export const mockDisputes = backend?.disputes ?? null;
/** The fake chat backend (owner's addition): chats, requests, blocks, flags. */
export const mockChat = backend?.chat ?? null;
/** The fake seller analytics backend and events intake (F11). */
export const mockAnalytics = backend?.analytics ?? null;
/** The fake notifications backend (F9): the event bus and worker. Pushes become local ones. */
export const mockNotifications = backend?.notifications ?? null;
/** The fake admin backend (F12): kill switches, flags and suspensions (driven by the panel). */
export const mockAdmin = backend?.admin ?? null;
/** F13: legal, consents, verification, data rights. */
export const mockCompliance = backend?.compliance ?? null;
/** R2 imports by CSV: the app's mock uploader hands it the file's bytes. */
export const mockImports = backend?.imports ?? null;
/** Onboarding (proposed): guidance state and the lifecycle nudges (Dev settings). */
export const mockOnboarding = backend?.onboarding ?? null;
/** The fake referrals and ambassadors backend (R8). */
export const mockReferrals = backend?.referrals ?? null;
/** R3 memberships mock (Dev settings renewal tools, tests). */
export const mockMemberships = backend?.memberships ?? null;
/** R5 physical orders (cart, delivery, holds, the order state machine). */
export const mockPhysicalOrders = backend?.physicalOrders ?? null;
/** R9 services (service orders, escrow timers, order files). */
export const mockServices = backend?.services ?? null;
/** R10 discovery (For You, leaderboards, collections): feed mode and latency for Dev settings. */
export const mockDiscovery = backend?.discovery ?? null;
/** R11 reviews and badges (cached aggregates, the nightly badge job, bombing alerts). */
export const mockReviews = backend?.reviews ?? null;

/** R12 Earner levels (Dev settings sale tools, tests). */
export const mockEarner = backend?.earner ?? null;
export const mockLeaderboards = backend?.leaderboards ?? null;
export const mockChallenges = backend?.challenges ?? null;
/** R14 campaigns: Dev settings plays Nexa (reviews, account checks, decisions) until Part B. */
export const mockCampaigns = backend?.campaigns ?? null;
export const mockAirdrops = backend?.airdrops ?? null;
/** R15 events and tickets: Dev settings plays Nexa (reviews, sell out) until Part B. */
export const mockEvents = backend?.events ?? null;

const mockOrOneServer: FetchLike = backend
  ? backend.fetch({
      delayMs: config.mockDelayMs,
      failureRate: config.mockFailureRate,
      scenario: config.mockScenario,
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
  : (url, init) => fetch(url, init);

const send = config.useMocks ? withRealModules(mockOrOneServer) : mockOrOneServer;
const transport = refuseOffline(noticeMaintenance(send));

/** Where requests go: the shared mock server when set, else the API (or the in-process mock). */
const baseUrl = (config.useMocks && config.mockServerUrl) || config.apiUrl;

/** Client for public endpoints (OTP, refresh, logout). Never attaches or refreshes tokens. */
export const publicApi = createApiClient({ baseUrl, fetch: transport });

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
  baseUrl,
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
