import { create } from 'zustand';

/**
 * Feature flags: the server's values (GET /v1/flags, set from the admin panel, F12) over these
 * built-in defaults (the fallback offline or before the first answer), with Dev settings
 * overrides on top. `readFlag` could read PostHog instead without changing any screen.
 */
export const defaultFlags = {
  /**
   * Services and escrow (R9): service listings with packages and requirements, service orders
   * held in escrow, seller service inbox, "In escrow" in earnings, store and Library Services
   * tabs (it replaced `servicesTab`).
   */
  services: false,
  /** Retainers (R9): monthly retainer packages through the R3 renewal engine (needs `services`). */
  retainers: false,
  /** Tips (R1): tip button and sheet, Top Supporters, seller tip settings, tips in earnings. */
  tips: false,
  /** Pay what you want (R1): PWYW pricing in the editor, amount picker when buying. */
  payWhatYouWant: false,
  /** Bundles (R1): bundle builder, bundle pages, library grouping, "Also in this bundle". */
  bundles: false,
  /** Imports (R2): move listings from another platform by CSV; imported rows land as drafts. */
  imports: false,
  /** Import customers (R2): a customer list by CSV, after the consent step (needs `imports`). */
  importCustomers: false,
  /** Invite imported customers (R2): one email in the seller's name (needs `importCustomers`). */
  importInvites: false,
  /**
   * Memberships (R3): tiers, joining, Manage, renewals and grace, members-only posts and drip,
   * renewal notifications, the Library Subscriptions tab (it replaced `subscriptionsTab`).
   */
  memberships: false,
  /** Broadcast (R3): creator channels in Messages, read only for fans (needs `memberships`). */
  broadcast: false,
  /** Referrals (R8): Refer and earn, the code at sign-up, referral earnings and notifications. */
  referrals: false,
  /** Campus ambassadors (R8): the ambassador dashboard and monthly pay. */
  ambassadors: false,
  /** Referral leaderboard and the "Top referrer" store badge (R8). */
  affiliateLeaderboard: false,
  /**
   * Reviews (R11): reviews from verified purchasers, rating summaries on products, stores, cards
   * and search, the seller's Reviews tab and replies, review notifications.
   */
  reviews: false,
  /**
   * Seller badges (R11): server-awarded badges (Verified seller, 100+ sold) on stores and cards
   * and the Badges progress screen. On: Verified means the R11 badge, not the identity tier.
   */
  sellerBadges: false,
  /** Earner levels (R12): levels, badges, the level-up moment and the Earner card. */
  earnerLevels: false,
  /** Earner leaderboards (R12): the hub, monthly ranks and the seller's privacy settings. */
  earnerLeaderboards: false,
  /** Challenges (R12): join, progress, results. */
  challenges: false,
  /** Rewards (R12): claiming a hoodie won in a challenge and following it. */
  rewards: false,
  /** Airdrops (R12): money from Nexa in Earnings, with its own icon and a small moment. */
  airdrops: false,
  /** Clipping and UGC campaigns (R14): Get paid to post, and a seller's own campaigns. */
  campaigns: false,
  /** Brand accounts running campaigns (R14 Part B). Needs `campaigns`. */
  brandAccounts: false,
  /** Checking accounts and views through a platform's API (R14 Part B). Needs `campaigns`. */
  campaignApiVerification: false,
  /** Events and tickets (R15): Events, tickets with a QR code, hosting an event. */
  events: false,
  /** Early payouts for trusted organisers (R15 Part B). Needs `events`. */
  eventEarlyPayouts: false,
  /** Sending a ticket to someone else, free (R15). Needs `events`. */
  eventTransfers: false,
  /** Leaderboards on Discover (R10): top creators and trending products, seller opt-out. */
  leaderboards: false,
  /** Featured collections (R10): Discover rail, Home section, collection pages. */
  featuredCollections: false,
  /** For You feed on Home (R10): rule-based, labelled featured items, feedback and undo. */
  forYouFeed: false,
  /** Student marketplace on Discover (R7). */
  studentMarketplace: false,
  /** Physical products and delivery (R4/R5): their analytics (stock-outs, delivery times). */
  physicalProducts: false,
  /** Physical orders (R5): cart, checkout with delivery, order tracking, seller order actions. */
  physicalOrders: false,
  /** Courier delivery (R5 Part B): courier quotes, booking and tracking. */
  courierDelivery: false,
  /** WhatsApp order messages (R5 Part B): the opt-in and the server's template sends. */
  whatsappOrderMessages: false,
  /**
   * Vendor analytics (R6): the physical sections in seller analytics (sales, stock, areas,
   * sources and links, returns, delivery, cart), tracking links and the share sheet's targets.
   */
  vendorAnalytics: false,
} as const satisfies Record<string, boolean>;

export type FlagKey = keyof typeof defaultFlags;

type FlagOverrides = {
  overrides: Partial<Record<FlagKey, boolean>>;
  setOverride: (key: FlagKey, value: boolean | undefined) => void;
};

/**
 * Mock mode only: release-module flags that start on, e.g. a screenshots build with
 * EXPO_PUBLIC_MOCK_FLAGS=forYouFeed,leaderboards. Ignored with the real server.
 */
export function mockFlagsFrom(value: string | undefined, useMocks: boolean) {
  const on: Partial<Record<FlagKey, boolean>> = {};
  if (!useMocks) return on;
  for (const name of (value ?? '').split(',').map((f) => f.trim())) {
    if (Object.hasOwn(defaultFlags, name)) on[name as FlagKey] = true;
  }
  return on;
}

/** Dev-only overrides (Dev settings screen, or EXPO_PUBLIC_MOCK_FLAGS). Not persisted. */
export const useFlagOverrides = create<FlagOverrides>((set) => ({
  overrides: mockFlagsFrom(
    process.env.EXPO_PUBLIC_MOCK_FLAGS,
    process.env.EXPO_PUBLIC_USE_MOCKS === 'true',
  ),
  setOverride: (key, value) =>
    set((s) => {
      const overrides = { ...s.overrides };
      if (value === undefined) delete overrides[key];
      else overrides[key] = value;
      return { overrides };
    }),
}));

type ServerFlags = {
  /** GET /v1/flags (F12, proposed): set from the admin panel. Unknown keys are ignored. */
  values: Partial<Record<FlagKey, boolean>>;
  setValues: (flags: Record<string, boolean>) => void;
};

/** The server's flag values (FlagsSync keeps them fresh). Not persisted: defaults until then. */
export const useServerFlags = create<ServerFlags>((set) => ({
  values: {},
  setValues: (flags) =>
    set(() => {
      const values: Partial<Record<FlagKey, boolean>> = {};
      for (const key of Object.keys(defaultFlags) as FlagKey[]) {
        if (typeof flags[key] === 'boolean') values[key] = flags[key];
      }
      return { values };
    }),
}));

/** Dev override, else the server's value, else the built-in default. */
const resolve = (
  key: FlagKey,
  overrides: Partial<Record<FlagKey, boolean>>,
  server: Partial<Record<FlagKey, boolean>>,
) => overrides[key] ?? server[key] ?? defaultFlags[key];

/** The value of a flag outside React. */
export function readFlag(key: FlagKey): boolean {
  return resolve(key, useFlagOverrides.getState().overrides, useServerFlags.getState().values);
}

/** The value of a flag. Re-renders when an override or the server's value changes. */
export function useFeatureFlag(key: FlagKey): boolean {
  const override = useFlagOverrides((s) => s.overrides[key]);
  const server = useServerFlags((s) => s.values[key]);
  return override ?? server ?? defaultFlags[key];
}

/** True when any of these flags is on (a page or read that several modules share). */
export function useAnyFlag(keys: FlagKey[]): boolean {
  const overrides = useFlagOverrides((s) => s.overrides);
  const server = useServerFlags((s) => s.values);
  return keys.some((key) => resolve(key, overrides, server));
}

/** Whether a flag named by the server (e.g. a metric's `flag`) is on. Unknown names: off. */
export function useFlagByName(): (name: string | null) => boolean {
  const overrides = useFlagOverrides((s) => s.overrides);
  const server = useServerFlags((s) => s.values);
  return (name) => {
    if (!name) return true;
    if (!(name in defaultFlags)) return false;
    return resolve(name as FlagKey, overrides, server);
  };
}
