import { create } from 'zustand';

/** Mock API speeds (F10 Dev settings): per-request latency only; images come from the real web. */
export type MockNetwork = 'default' | 'fast' | '3g' | 'slow';

/** Latency for a request under a network preset (3G: 600 ms ± 150 ms jitter). */
export function networkDelayMs(network: MockNetwork, fallbackMs: number, random = Math.random) {
  switch (network) {
    case 'fast':
      return 50;
    case '3g':
      return 450 + Math.round(random() * 300);
    case 'slow':
      return 2500;
    default:
      return fallbackMs;
  }
}

/** Dev-only switches that make the mock API fail on purpose (Dev settings screen). */
type MockControlState = {
  /** SMS channel down: OTP requests with channel "sms" return SMS_UNAVAILABLE. */
  smsDown: boolean;
  /** OTP request/verify return RATE_LIMITED. */
  rateLimited: boolean;
  /** Every mocked request fails as if there were no network. */
  offline: boolean;
  /** Every simulated store image upload fails (otherwise about 1 in 6 do). */
  uploadsFail: boolean;
  /** Every product upload part fails as if the network dropped. */
  networkDrops: boolean;
  /** Every finished product file fails the mock virus scan. */
  filesRejected: boolean;
  /** Library (F5): signed URLs last 20 s instead of 5 minutes. */
  shortSignedUrls: boolean;
  /** Library (F5): act as a brand-new device (to hit the 2-device limit). */
  actAsNewDevice: boolean;
  /** Library (F5): throttled 4G (170 ms per request, 4 Mbps for files). */
  throttle4g: boolean;
  /** Checkout (F6): the kill switch is on (CHECKOUT_DISABLED). */
  checkoutDisabled: boolean;
  /** The server is closed for maintenance: every request answers 503 MAINTENANCE. */
  maintenance: boolean;
  /** The oldest app version the server accepts (null: any). */
  minimumVersion: string | null;
  /** Checkout (F6): bank transfers / USSD confirm after 15 s instead of 2 minutes. */
  fastTransfers: boolean;
  /** F10: mock API speed. `default` uses EXPO_PUBLIC_MOCK_DELAY_MS. */
  network: MockNetwork;
  /** F10: Home includes the featured section (R10; off on the server by default). */
  homeFeatured: boolean;
  /** F10: Home includes a section type this app doesn't know (it must be skipped). */
  homeUnknownSection: boolean;
  /** F11: analytics answers DATA_NOT_READY (rollups still processing). */
  analyticsProcessing: boolean;
  /** R12: accounts used on this phone count as linked (off: all mock logins share it). */
  linkSharedDevices: boolean;
  set: (patch: Partial<Omit<MockControlState, 'set'>>) => void;
};

export const useMockControl = create<MockControlState>((set) => ({
  smsDown: false,
  rateLimited: false,
  offline: false,
  uploadsFail: false,
  networkDrops: false,
  linkSharedDevices: false,
  filesRejected: false,
  shortSignedUrls: false,
  actAsNewDevice: false,
  throttle4g: false,
  checkoutDisabled: false,
  maintenance: false,
  minimumVersion: null,
  fastTransfers: false,
  network: 'default',
  homeFeatured: false,
  homeUnknownSection: false,
  analyticsProcessing: false,
  set: (patch) => set(patch),
}));

/** The throttled 4G profile (Dev settings). Close to Chrome DevTools' "Fast 4G" latency, with
 * a lower, more Nigerian-network-like bandwidth. */
export const THROTTLED_4G = { latencyMs: 170, bytesPerSec: (4 * 1024 * 1024) / 8 };

/** The device id the mock sees when "act as a new device" is on. */
export const OTHER_DEVICE_ID = 'dev_dev_settings_other';
