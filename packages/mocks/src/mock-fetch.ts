import { needsAttemptKey, type FetchLike } from '@nexa/api-contract';

import type { MockAdminServer } from './admin/server';
import { MockAuthServer } from './auth/server';
import { memoryPersistence } from './persistence';
import { handleMockRequest, type MockFlags, type MockScenario } from './handlers';
import type { MockChatServer } from './chat/server';
import type { MockComplianceServer } from './compliance/server';
import type { MockSearchServer } from './search/server';
import type { MockAnalyticsServer } from './analytics/server';
import type { MockDisputeServer } from './disputes/server';
import type { MockEarningsServer } from './earnings/server';
import type { MockLibraryServer } from './library/server';
import type { MockNotificationServer } from './notifications/server';
import type { MockOnboardingServer } from './onboarding/server';
import type { MockReferralServer } from './referrals/server';
import type { MockOrderServer } from './orders/server';
import type { MockBundleServer } from './bundles/server';
import type { MockTipServer } from './tips/server';
import type { MockImportServer } from './imports/server';
import type { MockMembershipServer } from './memberships/server';
import type { MockCampusServer } from './campus/server';
import type { MockPhysicalOrderServer } from './physical/orders';
import type { MockServiceServer } from './services/server';
import type { MockAirdropServer } from './earner/airdrops';
import type { MockChallengeServer } from './earner/challenges';
import type { MockLeaderboardServer } from './earner/leaderboards';
import type { MockEarnerServer } from './earner/server';
import type { MockReviewServer } from './reviews/server';
import type { MockCampaignServer } from './campaigns/server';
import type { MockEventServer } from './events/server';
import { MockProductServer } from './products/server';
import { MockStoreServer } from './stores/server';
import type { MockDiscoveryServer } from './discovery/server';

export type MockFetchOptions = {
  /** Artificial latency per request, so loading states are visible. */
  delayMs?: number;
  /** 0–1. Share of requests that fail with a 500, so error states are visible. */
  failureRate?: number;
  scenario?: MockScenario;
  /** The fake backend. Defaults to a fresh in-memory one (handy for tests). */
  server?: MockAuthServer;
  /** The fake stores backend. Defaults to an in-memory one tied to `server`. */
  stores?: MockStoreServer;
  /** The fake products backend (F4). Defaults to an in-memory one tied to the others. */
  products?: MockProductServer;
  /** The fake library backend (F5). Optional: without it library routes return 404. */
  library?: MockLibraryServer;
  /** The fake checkout backend (F6). Optional: without it order routes return 404. */
  orders?: MockOrderServer;
  /** The fake earnings backend (F7). */
  earnings?: MockEarningsServer;
  /** The fake refunds and disputes backend (F8). */
  disputes?: MockDisputeServer;
  /** The fake notifications backend: event bus and worker (F9). */
  notifications?: MockNotificationServer;
  /** The fake chat backend (owner's addition). */
  chat?: MockChatServer;
  /** The fake search and discovery backend (F10). Without it, Home falls back to F0's. */
  search?: MockSearchServer;
  /** The fake seller analytics backend and events intake (F11). */
  analytics?: MockAnalyticsServer;
  /** The fake admin backend (F12): /admin/v1, GET /v1/flags and the kill switches. */
  admin?: MockAdminServer;
  /** Legal, consents, verification, data rights (F13). */
  compliance?: MockComplianceServer;
  tips?: MockTipServer;
  bundles?: MockBundleServer;
  /** R2 imports by CSV (proposed). */
  imports?: MockImportServer;
  /** Onboarding state (proposed). */
  onboarding?: MockOnboardingServer;
  /** Referrals and ambassadors (R8, proposed). */
  referrals?: MockReferralServer;
  /** R3 memberships (proposed). */
  memberships?: MockMembershipServer;
  /** R5 physical orders (proposed). */
  physicalOrders?: MockPhysicalOrderServer;
  /** R9 services and escrow (proposed). */
  services?: MockServiceServer;
  /** R7 student marketplace (proposed). */
  campus?: MockCampusServer;
  discovery?: MockDiscoveryServer;
  /** R12 Earner (proposed). */
  earner?: MockEarnerServer;
  /** R12 Part B (proposed). */
  leaderboards?: MockLeaderboardServer;
  challenges?: MockChallengeServer;
  airdrops?: MockAirdropServer;
  /** R11 reviews and badges (proposed). */
  reviews?: MockReviewServer;
  campaigns?: MockCampaignServer;
  /** R15 events and tickets (proposed). */
  events?: MockEventServer;
  /** Latency read on every request (Dev settings "4G (throttled)"); overrides delayMs. */
  getDelayMs?: () => number;
  /** Read on every request so the Dev settings toggles apply immediately. */
  getFlags?: () => MockFlags & { offline: boolean };
  /** Injected for deterministic tests. */
  random?: () => number;
};

const wait = (ms: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve, reject) => {
    if (ms <= 0) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    });
  });

const json = (status: number, body: unknown) =>
  new Response(status === 204 || body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function header(init: RequestInit, name: string) {
  const headers = init.headers as Record<string, string> | undefined;
  return headers?.[name];
}

function lowerCaseHeaders(init: RequestInit) {
  const headers = (init.headers ?? {}) as Record<string, string>;
  return Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
}

/**
 * The contract's rule for actions that move money or stock (audit M-02): a key is required; a
 * repeat gets the first answer and does nothing. Paying and refund requests keep their own keys
 * in their servers, so only the requirement is checked here for them.
 */
const OWN_KEYS = /^\/v1\/orders\/[^/]+\/(pay|refund-request)$/;

type Answer = { status: number; body: unknown };

function createReplays() {
  const seen = new Map<string, { content: string; answer: Promise<Answer> }>();
  return async (init: RequestInit, url: string, act: () => Promise<Answer>): Promise<Answer> => {
    const method = init.method ?? 'GET';
    const path = url.replace(/^[a-z]+:\/\/[^/]+/i, '').split('?')[0]!;
    const own = method === 'POST' && OWN_KEYS.test(path);
    if (!needsAttemptKey(method, path)) return act();
    const key = lowerCaseHeaders(init)['idempotency-key'];
    if (!key || key.length < 16 || key.length > 64) {
      return {
        status: 400,
        body: {
          code: 'VALIDATION_ERROR',
          message: 'Send an Idempotency-Key (16 to 64 characters).',
        },
      };
    }
    if (own) return act();
    const slot = `${method} ${path} ${key}`;
    const content = typeof init.body === 'string' ? init.body : '';
    const first = seen.get(slot);
    if (first) {
      return first.content === content
        ? first.answer
        : {
            status: 409,
            body: {
              code: 'IDEMPOTENCY_CONFLICT',
              message: 'This was already sent with other details. Please try again.',
            },
          };
    }
    const answer = act();
    seen.set(slot, { content, answer });
    // Only what was done is remembered: a refusal can be tried again with the same key.
    const forget = () => seen.delete(slot);
    await answer.then((a) => (a.status < 300 ? undefined : forget()), forget);
    return answer;
  };
}

/** A fetch replacement that answers from fixtures and the mock auth server. */
export function createMockFetch({
  delayMs = 0,
  failureRate = 0,
  scenario = 'default',
  server = new MockAuthServer({ persistence: memoryPersistence(), accessTokenTtlSec: 900 }),
  getFlags = () => ({ smsDown: false, rateLimited: false, offline: false }),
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
  getDelayMs,
  random = Math.random,
}: MockFetchOptions = {}): FetchLike {
  const storeServer =
    stores ?? new MockStoreServer({ auth: server, persistence: memoryPersistence() });
  const productServer =
    products ??
    new MockProductServer({ auth: server, stores: storeServer, persistence: memoryPersistence() });
  const replay = createReplays();
  return async (url, init) => {
    await wait(getDelayMs?.() ?? delayMs, init.signal);
    // Kill switches from the admin panel add to the Dev settings ones (F12).
    const flags = { ...getFlags() };
    if (admin) {
      const off = await admin.switchFlags();
      flags.checkoutDisabled = !!flags.checkoutDisabled || off.checkoutDisabled;
      flags.signupsDisabled = !!flags.signupsDisabled || off.signupsDisabled;
      flags.publishingDisabled = !!flags.publishingDisabled || off.publishingDisabled;
      flags.uploadsDisabled = !!flags.uploadsDisabled || off.uploadsDisabled;
    }

    // F13: tiers come from the compliance state (earnings reads them synchronously).
    await compliance?.ready();
    // Like a real fetch with no network: reject instead of responding.
    if (flags.offline) throw new TypeError('Network request failed');

    if (random() < failureRate) {
      return json(500, {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong on our side. Please try again.',
      });
    }

    const body =
      typeof init.body === 'string'
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : undefined;
    const { status, body: responseBody } = await replay(init, url, () =>
      handleMockRequest(
        {
          method: init.method ?? 'GET',
          url,
          body,
          authorization: header(init, 'Authorization'),
          headers: lowerCaseHeaders(init),
        },
        {
          server,
          stores: storeServer,
          products: productServer,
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
          scenario,
          flags,
        },
      ),
    );
    return json(status, responseBody);
  };
}
