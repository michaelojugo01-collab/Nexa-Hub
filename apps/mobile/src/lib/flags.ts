import { create } from 'zustand';

/**
 * Feature flags: the server's values (GET /v1/flags, set from the admin panel, F12) over these
 * built-in defaults (the fallback offline or before the first answer), with Dev settings
 * overrides on top. `readFlag` could read PostHog instead without changing any screen.
 */
export const defaultFlags = {
  /** Services tabs on store pages and in the library (R9, a later release module). */
  servicesTab: false,
  /** Library Subscriptions tab (R3, a later release module). */
  subscriptionsTab: false,
  /** Tips (R1): tip notifications. */
  tips: false,
  /** Memberships (R3): broadcast channels in Messages, renewal and drop notifications. */
  memberships: false,
  /** Referrals (R8): Refer and earn, the code at sign-up, referral earnings and notifications. */
  referrals: false,
  /** Campus ambassadors (R8): the ambassador dashboard and monthly pay. */
  ambassadors: false,
  /** Referral leaderboard and the "Top referrer" store badge (R8). */
  affiliateLeaderboard: false,
  /** Reviews (R11): review notifications. */
  reviews: false,
  /** Earner levels (R12): level-up notifications. */
  earnerLevels: false,
  /** Leaderboards on Discover (R12): top creators and trending products. */
  leaderboards: false,
  /** Featured collections on Discover (R10). */
  featuredCollections: false,
  /** Student marketplace on Discover (R7). */
  studentMarketplace: false,
  /** Physical products and delivery (R4/R5): their analytics (stock-outs, delivery times). */
  physicalProducts: false,
} as const satisfies Record<string, boolean>;

export type FlagKey = keyof typeof defaultFlags;

type FlagOverrides = {
  overrides: Partial<Record<FlagKey, boolean>>;
  setOverride: (key: FlagKey, value: boolean | undefined) => void;
};

/** Dev-only overrides (Dev settings screen). Not persisted. */
export const useFlagOverrides = create<FlagOverrides>((set) => ({
  overrides: {},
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
