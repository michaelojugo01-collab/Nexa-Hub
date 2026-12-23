import { site } from '@nexa/config/site';
import type { MockScenario } from '@nexa/mocks';

// EXPO_PUBLIC_* values are inlined at build time. They are NOT secret: never put keys here.
// Each must be read as a literal `process.env.EXPO_PUBLIC_X` for Expo to inline it.

function toNumber(value: string | undefined, fallback: number) {
  const n = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(n) ? n : fallback;
}

export const config = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL || site.api.staging,
  useMocks: process.env.EXPO_PUBLIC_USE_MOCKS === 'true',
  /**
   * Mock mode only: the parts of the API that start as "real", e.g. "accounts,catalogue"
   * (`API_MODULES`). Empty = every part is the mock. Dev settings can change it while running.
   */
  realModules: process.env.EXPO_PUBLIC_REAL_MODULES,
  /** The API on your own machine. A phone needs the machine's address in the network here. */
  localApiUrl: process.env.EXPO_PUBLIC_LOCAL_API_URL || site.api.local,
  /**
   * Dev settings and the Components screen: development builds, and mock-mode builds made with
   * the `screenshots` EAS profiles. Never without mocks, so never in a production build.
   */
  devTools:
    __DEV__ ||
    (process.env.EXPO_PUBLIC_USE_MOCKS === 'true' && process.env.EXPO_PUBLIC_DEV_TOOLS === 'true'),
  /**
   * F12: the shared local mock server (`pnpm mock:server`), e.g. http://192.168.1.20:4010.
   * Mock mode only. Empty = the in-process mock.
   */
  mockServerUrl: (process.env.EXPO_PUBLIC_MOCK_SERVER_URL ?? '').replace(/\/+$/, '') || null,
  mockDelayMs: toNumber(process.env.EXPO_PUBLIC_MOCK_DELAY_MS, 800),
  mockFailureRate: Math.min(1, Math.max(0, toNumber(process.env.EXPO_PUBLIC_MOCK_FAILURE_RATE, 0))),
  /** Access-token lifetime in mock mode. Set to 30 to test silent refresh quickly. */
  mockAccessTokenTtlSec: Math.max(
    5,
    toNumber(process.env.EXPO_PUBLIC_MOCK_ACCESS_TOKEN_TTL_SEC, 900),
  ),
  /** Lock the app when it returns from the background after this many seconds (spec: 5 min). */
  appLockAfterSec: Math.max(0, toNumber(process.env.EXPO_PUBLIC_APP_LOCK_AFTER_SEC, 300)),
  /** Share of simulated store image uploads that fail, so Retry can be seen (mock mode). */
  mockUploadFailureRate: Math.min(
    1,
    Math.max(0, toNumber(process.env.EXPO_PUBLIC_MOCK_UPLOAD_FAILURE_RATE, 0.15)),
  ),
  /** Share of finished product uploads that fail the mock virus scan. */
  mockFileRejectRate: Math.min(
    1,
    Math.max(0, toNumber(process.env.EXPO_PUBLIC_MOCK_FILE_REJECT_RATE, 0.1)),
  ),
  /** Share of upload parts that fail as if the network dropped (mock mode). */
  mockNetworkDropRate: Math.min(
    1,
    Math.max(0, toNumber(process.env.EXPO_PUBLIC_MOCK_NETWORK_DROP_RATE, 0.05)),
  ),
  /** Signed URL lifetime in mock mode (spec: about 5 minutes). Down to 20 s for testing. */
  mockSignedUrlTtlSec: Math.max(20, toNumber(process.env.EXPO_PUBLIC_MOCK_SIGNED_URL_TTL_SEC, 300)),
  /** How long the mock takes to stamp the buyer's watermark on a PDF (first open). */
  mockWatermarkMs: Math.max(0, toNumber(process.env.EXPO_PUBLIC_MOCK_WATERMARK_MS, 2000)),
  /** Mock bank transfer / USSD confirmation delay (Dev settings can make it 15 s). */
  mockTransferConfirmSec: Math.max(
    1,
    toNumber(process.env.EXPO_PUBLIC_MOCK_TRANSFER_CONFIRM_SEC, 120),
  ),
  /**
   * Generated products in the mock catalogue (F10, about 10 per store; same seed every run).
   * 0 = only the hand-written fixtures. Tests default to 0 for speed and opt in.
   */
  mockCatalogueSize: Math.max(
    0,
    toNumber(
      process.env.EXPO_PUBLIC_MOCK_CATALOGUE_SIZE,
      process.env.NODE_ENV === 'test' ? 0 : 5000,
    ),
  ),
  mockScenario: (process.env.EXPO_PUBLIC_MOCK_SCENARIO === 'empty'
    ? 'empty'
    : 'default') satisfies MockScenario as MockScenario,
} as const;
