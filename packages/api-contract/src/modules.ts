import type { FetchLike } from './client';

/**
 * The mock/real switch (backend Phase 0): while the backend is being built, each part of the
 * contract is answered by the mock or by the real API. Parts that share IDs or money switch
 * together. Development only: a production build always uses the real API for everything.
 */
export type ApiMode = 'mock' | 'real';

export const API_MODULES = [
  { key: 'accounts', name: 'Sign-in, profiles and stores' },
  { key: 'catalogue', name: 'Products and library' },
  { key: 'money', name: 'Buying, earnings and refunds' },
  { key: 'notifications', name: 'Notifications' },
  { key: 'chat', name: 'Messages' },
  { key: 'discovery', name: 'Home, search and collections' },
  { key: 'analytics', name: 'Analytics and tracking links' },
  { key: 'referrals', name: 'Referrals and ambassadors' },
  { key: 'tips', name: 'Tips' },
  { key: 'bundles', name: 'Bundles' },
  { key: 'imports', name: 'Imports' },
  { key: 'memberships', name: 'Memberships and broadcasts' },
  { key: 'physical', name: 'Physical products and delivery' },
  { key: 'services', name: 'Services and escrow' },
  { key: 'campus', name: 'Campus and student checks' },
  { key: 'reviews', name: 'Reviews and badges' },
  { key: 'earner', name: 'Levels, challenges and rewards' },
  { key: 'campaigns', name: 'Campaigns' },
  { key: 'events', name: 'Events and tickets' },
] as const;

export type ApiModule = (typeof API_MODULES)[number]['key'];
export type ApiModes = Partial<Record<ApiModule, ApiMode>>;

/** First match wins. A test holds this against every path in the contract. */
const RULES: [RegExp, ApiModule][] = [
  [/^ticketing|^me\/(events|tickets|campus-groups)(\/|$)/, 'events'],
  // Inside a store, a person or an order, but another part's work
  [/^stores\/[^/]+\/products/, 'catalogue'],
  [/^(stores\/[^/]+\/|me\/)tips?(-settings)?(\/|$)|^stores\/[^/]+\/supporters/, 'tips'],
  [/^stores\/[^/]+\/bundles|^products\/[^/]+\/bundles|^bundles/, 'bundles'],
  [/^stores\/[^/]+\/(tiers|posts|membership)|^(me\/store\/)?(tiers|posts)/, 'memberships'],
  [/^me\/store\/(subscribers|membership-settings|broadcasts)|^(me\/)?channels/, 'memberships'],
  [/^me\/subscriptions/, 'memberships'],
  [/^(stores|products)\/[^/]+\/(reviews|badges)|^orders\/[^/]+\/review-/, 'reviews'],
  [/^(me\/)?reviews|^me\/badges|^seller\//, 'reviews'],
  [
    /^checkout\/service|^orders\/[^/]+\/(requirements|notes|approve|revision|cancel-late|files)/,
    'services',
  ],
  [/^service-|^me\/sales\/services/, 'services'],
  [
    /^products\/[^/]+\/(physical|variants|stock|inventory|photos|movements|suggestions|restock-alerts)/,
    'physical',
  ],
  [
    /^(physical-categories|delivery-areas|cart|checkout)(\/|$)|^me\/(inventory|addresses)/,
    'physical',
  ],
  [/^me\/(sales\/physical|order-updates|store\/(delivery-defaults|whatsapp))/, 'physical'],
  [/^orders\/[^/]+\/(confirm-received|return|problem)/, 'physical'],
  [/^leaderboards\/(campaigns|clippers)|^(me\/)?campaigns/, 'campaigns'],
  [/^me\/(submissions|social-accounts|brand)(\/|$)/, 'campaigns'],
  [
    /^me\/(earner|leaderboard-privacy|rewards|airdrops)|^challenges|^leaderboards$|^leaderboards\/earners/,
    'earner',
  ],
  [/^(me\/)?campus|^me\/student-verification|^student-marketplace/, 'campus'],
  // Whole parts
  [/^(products|product-types|tags|fees|library|reports)(\/|$)/, 'catalogue'],
  [/^(orders|webhooks|disputes|evidence|earnings|banks|payouts|payout-account)(\/|$)/, 'money'],
  [/^(notifications|notification-preferences|devices)(\/|$)/, 'notifications'],
  [/^(conversations|messages|chat|blocks)(\/|$)/, 'chat'],
  [/^(discover|search|feed|leaderboards|collections)(\/|$)|^me\/store\/leaderboard/, 'discovery'],
  [/^(events|analytics|tracking-links|links)(\/|$)/, 'analytics'],
  [/^(referrals|ambassador)(\/|$)/, 'referrals'],
  [/^(imports|unsubscribe)(\/|$)/, 'imports'],
];

/** The admin panel's areas, by the part whose data they manage. The rest is `accounts`. */
const ADMIN: Record<string, ApiModule> = {
  moderation: 'catalogue',
  reports: 'catalogue',
  lists: 'catalogue',
  disputes: 'money',
  payouts: 'money',
  ledger: 'money',
  adjustments: 'money',
  'referral-reviews': 'referrals',
  ambassadors: 'referrals',
  'ambassador-months': 'referrals',
  'ambassador-campuses': 'referrals',
  featured: 'discovery',
  collections: 'discovery',
  feed: 'discovery',
  leaderboards: 'discovery',
  'tip-messages': 'tips',
  imports: 'imports',
  subscriptions: 'memberships',
  products: 'physical',
  'physical-orders': 'physical',
  couriers: 'physical',
  'whatsapp-messages': 'physical',
  'service-orders': 'services',
  'student-verifications': 'campus',
  campuses: 'campus',
  reviews: 'reviews',
  'review-alerts': 'reviews',
  badges: 'reviews',
  'badge-criteria': 'reviews',
  earners: 'earner',
  challenges: 'earner',
  'reward-claims': 'earner',
  'reward-stock': 'earner',
  airdrops: 'earner',
  'leaderboard-exclusions': 'earner',
};

/** The path and query of an address (React Native's own URL class can't be relied on). */
const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/, '');

/** Which part of the contract answers this address. */
export function moduleOf(url: string): ApiModule {
  const path = pathOf(url).split('?')[0]!;
  const admin = /^\/admin\/v1\/([^/]+)/.exec(path);
  if (admin) return (Object.hasOwn(ADMIN, admin[1]!) && ADMIN[admin[1]!]) || 'accounts';
  const rest = path.replace(/^\/v1\//, '');
  return RULES.find(([rule]) => rule.test(rest))?.[1] ?? 'accounts';
}

/** A list such as "accounts,catalogue" (an environment variable) as switches. "all" is every part. */
export function realModules(list: string | undefined): ApiModes {
  const names = (list ?? '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
  const keys: readonly string[] = API_MODULES.map((m) => m.key);
  const unknown = names.find((n) => n !== 'all' && !keys.includes(n));
  if (unknown) throw new Error(`"${unknown}" is not a part of the API: ${keys.join(', ')}.`);
  const chosen = names.includes('all') ? keys : names;
  return Object.fromEntries(chosen.map((n) => [n, 'real'])) as ApiModes;
}

type Prepare = (init: RequestInit) => RequestInit;

/** Sends each request to the mock or the real API, as switched at that moment. */
export function switchedFetch(options: {
  modes: () => ApiModes;
  mock: FetchLike;
  real: FetchLike;
  realUrl: () => string;
  /** The signed-in person, in a form the other side understands (see `DEV_USER_HEADER`). */
  forMock?: Prepare;
  forReal?: Prepare;
}): FetchLike {
  const same: Prepare = (init) => init;
  return (url, init) =>
    options.modes()[moduleOf(url)] === 'real'
      ? options.real(options.realUrl() + pathOf(url), (options.forReal ?? same)(init))
      : options.mock(url, (options.forMock ?? same)(init));
}

/**
 * While sign-in is still the mock's, the real API can't know the mock's tokens. On this machine
 * only, the app then names the sample person here (`usr_adaeze`); the API ignores it until the
 * engineer uses it, for APP_ENV=local and nowhere else.
 */
export const DEV_USER_HEADER = 'X-Nexa-Dev-User';
