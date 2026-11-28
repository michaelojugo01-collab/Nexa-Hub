import { create } from 'zustand';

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
  /** Checkout (F6): bank transfers / USSD confirm after 15 s instead of 2 minutes. */
  fastTransfers: boolean;
  set: (patch: Partial<Omit<MockControlState, 'set'>>) => void;
};

export const useMockControl = create<MockControlState>((set) => ({
  smsDown: false,
  rateLimited: false,
  offline: false,
  uploadsFail: false,
  networkDrops: false,
  filesRejected: false,
  shortSignedUrls: false,
  actAsNewDevice: false,
  throttle4g: false,
  checkoutDisabled: false,
  fastTransfers: false,
  set: (patch) => set(patch),
}));

/** The throttled 4G profile (Dev settings). Close to Chrome DevTools' "Fast 4G" latency, with
 * a lower, more Nigerian-network-like bandwidth. */
export const THROTTLED_4G = { latencyMs: 170, bytesPerSec: (4 * 1024 * 1024) / 8 };

/** The device id the mock sees when "act as a new device" is on. */
export const OTHER_DEVICE_ID = 'dev_dev_settings_other';
