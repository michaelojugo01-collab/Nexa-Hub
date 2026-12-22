import type { AdminPermission, AdminRole, AdminSection, KillSwitchKey } from '@nexa/api-contract';

/**
 * The permission matrix (F12, the owner approved the proposal of 2026-12-03). The SERVER
 * enforces it on every call; the panel only reads `permissions` to hide what it can't use.
 * Parts A and B; Part C (approved 2026-12-03) adds payouts, ledger, adjustments, featured,
 * metrics and admin users.
 */
export const ROLE_PERMISSIONS: Record<AdminRole, readonly AdminPermission[]> = {
  support: [
    'earners.view',
    'leaderboards.view',
    'challenges.view',
    'rewards.view',
    'rewards.act',
    'airdrops.view',
    'users.view',
    'users.restrict',
    'flags.view',
    'kill_switches.view',
    'audit.view_own',
    'exports.create',
    'reports.view',
    'reports.triage',
    'lists.view',
    'name_claims.file',
    'disputes.view',
    'disputes.note',
    'disputes.decide',
    'payouts.view',
    'metrics.view',
    'imports.view',
    'imports.cancel',
    'memberships.view',
    'memberships.cancel',
  ],
  moderator: [
    'leaderboards.view',
    'challenges.view',
    'rewards.view',
    'leaderboards.exclude',
    'challenges.edit',
    'users.view',
    'users.restrict',
    'users.suspend',
    'flags.view',
    'kill_switches.view',
    'kill_switches.publishing',
    'kill_switches.uploads',
    'audit.view_own',
    'exports.create',
    'moderation.view',
    'moderation.decide',
    'reports.view',
    'reports.triage',
    'reports.act',
    'lists.view',
    'lists.edit',
    'name_claims.file',
    'name_claims.decide',
    'disputes.view',
    'featured.view',
    'featured.edit',
    'metrics.view',
  ],
  finance: [
    'challenges.view',
    'airdrops.view',
    'airdrops.propose',
    'airdrops.approve',
    'earners.view',
    'earners.reset',
    'users.view',
    'users.reveal_contact',
    'users.reveal_bank',
    'flags.view',
    'kill_switches.view',
    'kill_switches.checkout',
    'kill_switches.payouts',
    'audit.view_own',
    'exports.create',
    'disputes.view',
    'kyc.view',
    'kyc.decide',
    'kyc.reveal',
    'payouts.view',
    'payouts.act',
    'payouts.freeze',
    'ledger.view',
    'adjustments.propose',
    'adjustments.approve',
    'memberships.view',
    'memberships.cancel',
    'metrics.view',
  ],
  super_admin: [
    'leaderboards.view',
    'challenges.view',
    'rewards.view',
    'leaderboards.exclude',
    'challenges.edit',
    'rewards.act',
    'airdrops.view',
    'airdrops.propose',
    'airdrops.approve',
    'earners.view',
    'earners.reset',
    'users.view',
    'users.restrict',
    'users.suspend',
    'users.reveal_contact',
    'users.reveal_bank',
    'flags.view',
    'flags.edit',
    'kill_switches.view',
    'kill_switches.checkout',
    'kill_switches.payouts',
    'kill_switches.signups',
    'kill_switches.publishing',
    'kill_switches.uploads',
    'audit.view_own',
    'audit.view_all',
    'exports.create',
    'moderation.view',
    'moderation.decide',
    'reports.view',
    'reports.triage',
    'reports.act',
    'lists.view',
    'lists.edit',
    'name_claims.file',
    'name_claims.decide',
    'disputes.view',
    'disputes.note',
    'disputes.decide',
    'kyc.view',
    'kyc.decide',
    'kyc.reveal',
    'payouts.view',
    'payouts.act',
    'payouts.freeze',
    'ledger.view',
    'adjustments.propose',
    'adjustments.approve',
    'featured.view',
    'featured.edit',
    'metrics.view',
    'admin_users.manage',
    'imports.view',
    'imports.cancel',
    'memberships.view',
    'memberships.cancel',
  ],
};

/** Sections (Parts A, B and C, F13 KYC, R5 physical orders), in sidebar order, per role. Metrics are on Home. */
export const ROLE_SECTIONS: Record<AdminRole, readonly AdminSection[]> = {
  support: [
    'home',
    'users',
    'reports',
    'lists',
    'disputes',
    'physical_orders',
    'payouts',
    'earners',
    'leaderboards',
    'challenges',
    'reward_claims',
    'airdrops',
    'imports',
    'flags',
    'kill_switches',
    'audit_log',
  ],
  moderator: [
    'home',
    'users',
    'moderation',
    'reports',
    'lists',
    'disputes',
    'leaderboards',
    'challenges',
    'reward_claims',
    'featured',
    'flags',
    'kill_switches',
    'audit_log',
  ],
  finance: [
    'home',
    'users',
    'disputes',
    'physical_orders',
    'kyc',
    'payouts',
    'earners',
    'challenges',
    'airdrops',
    'ledger',
    'adjustments',
    'flags',
    'kill_switches',
    'audit_log',
  ],
  super_admin: [
    'home',
    'users',
    'moderation',
    'reports',
    'lists',
    'disputes',
    'physical_orders',
    'kyc',
    'payouts',
    'earners',
    'leaderboards',
    'challenges',
    'reward_claims',
    'airdrops',
    'ledger',
    'adjustments',
    'featured',
    'imports',
    'flags',
    'kill_switches',
    'audit_log',
    'admin_users',
  ],
};

/** F12 Part C defaults (not final, docs/decisions.md). */
export const FEATURED_POSITIONS = 6;
export const FEATURED_MAX_DAYS = 30;
/** Adjustments above ₦500,000 need a super-admin as the second approver. */
export const ADJUSTMENT_SUPER_ADMIN_ABOVE_KOBO = 50_000_000;
export const ADJUSTMENT_EXPIRY_DAYS = 7;

export const ROLE_LABEL: Record<AdminRole, string> = {
  support: 'support',
  moderator: 'moderator',
  finance: 'finance',
  super_admin: 'super-admin',
};

/** Mock admin accounts. Password `nexa-admin`, 2-step code `123456` (mock only). */
export const MOCK_ADMIN_PASSWORD = 'nexa-admin';
export const MOCK_ADMIN_TWO_STEP_CODE = '123456';
export const adminAccounts: { id: string; name: string; email: string; role: AdminRole }[] = [
  { id: 'adm_bisi', name: 'Bisi Adeyemi', email: 'bisi@nexahub.ng', role: 'support' },
  { id: 'adm_kemi', name: 'Kemi Bello', email: 'kemi@nexahub.ng', role: 'moderator' },
  { id: 'adm_femi', name: 'Femi Ojo', email: 'femi@nexahub.ng', role: 'finance' },
  { id: 'adm_ife', name: 'Ifeoma Eze', email: 'ifeoma@nexahub.ng', role: 'finance' },
  { id: 'adm_ola', name: 'Ola Danjuma', email: 'ola@nexahub.ng', role: 'super_admin' },
];

/**
 * Release-module flags the panel controls. Keys equal the app's `defaultFlags`
 * (apps/mobile/src/lib/flags.ts; a test keeps them equal). All off by default.
 */
export const FLAG_CATALOGUE: {
  key: string;
  name: string;
  description: string;
  module: string;
}[] = [
  {
    key: 'servicesTab',
    name: 'Services',
    description: 'Services tabs on store pages and in the library.',
    module: 'R9',
  },
  {
    key: 'tips',
    name: 'Tips',
    description: 'Tip button, Top Supporters, tips in earnings and analytics, tip notifications.',
    module: 'R1',
  },
  {
    key: 'payWhatYouWant',
    name: 'Pay what you want',
    description: 'Sellers set a minimum and a suggested price; buyers choose what to pay.',
    module: 'R1',
  },
  {
    key: 'bundles',
    name: 'Bundles',
    description: 'Several of a seller’s products at one price; the buyer gets every item.',
    module: 'R1',
  },
  {
    key: 'imports',
    name: 'Imports',
    description:
      'Sellers move their listings from another platform by CSV; every row lands as a draft.',
    module: 'R2',
  },
  {
    key: 'importCustomers',
    name: 'Import customers',
    description: 'Sellers import a customer list by CSV, after confirming consent (needs Imports).',
    module: 'R2',
  },
  {
    key: 'importInvites',
    name: 'Invite imported customers',
    description:
      'One invite email in the seller’s name with an unsubscribe link (needs Import customers). Keep off at launch.',
    module: 'R2',
  },
  {
    key: 'memberships',
    name: 'Memberships',
    description:
      'Tiers, joining, renewals with grace, members-only posts and drip, the Library Subscriptions tab.',
    module: 'R3',
  },
  {
    key: 'broadcast',
    name: 'Broadcast',
    description: 'Creator channels in Messages, read only for fans (needs Memberships).',
    module: 'R3',
  },
  {
    key: 'referrals',
    name: 'Referrals',
    description: 'Referral earning notifications.',
    module: 'R8',
  },
  { key: 'reviews', name: 'Reviews', description: 'Review notifications.', module: 'R11' },
  {
    key: 'earnerLevels',
    name: 'Earner levels',
    description:
      'Levels, badges on stores, the level-up moment and the Earner card. Turning it on gives sellers the level they already earned, without a push.',
    module: 'R12',
  },
  {
    key: 'earnerLeaderboards',
    name: 'Earner leaderboards',
    description:
      'Top earners by month and category. Sales figures are hidden unless a seller shows them.',
    module: 'R12',
  },
  {
    key: 'challenges',
    name: 'Challenges',
    description: 'Sellers join, follow their progress and win rewards.',
    module: 'R12',
  },
  {
    key: 'rewards',
    name: 'Rewards',
    description:
      'Hoodie claims: size, address and delivery steps. Challenges with a hoodie need it.',
    module: 'R12',
  },
  {
    key: 'airdrops',
    name: 'Airdrops',
    description: 'Money from the marketing budget to sellers. Two admins and the caps apply.',
    module: 'R12',
  },
  {
    key: 'leaderboards',
    name: 'Leaderboards (discovery)',
    description: 'Top creators and trending products on Discover.',
    module: 'R12',
  },
  {
    key: 'featuredCollections',
    name: 'Featured collections',
    description: 'Featured collections on Discover.',
    module: 'R10',
  },
  {
    key: 'studentMarketplace',
    name: 'Student marketplace',
    description: 'Student marketplace on Discover.',
    module: 'R7',
  },
  {
    key: 'physicalProducts',
    name: 'Physical products',
    description: 'Physical products and delivery analytics.',
    module: 'R4/R5',
  },
  {
    key: 'physicalOrders',
    name: 'Physical orders',
    description: 'Cart, checkout with delivery, order tracking and seller order actions.',
    module: 'R5',
  },
  {
    key: 'courierDelivery',
    name: 'Courier delivery',
    description: 'Courier quotes, booking and tracking (own rider and pickup always work).',
    module: 'R5',
  },
  {
    key: 'whatsappOrderMessages',
    name: 'WhatsApp order messages',
    description:
      'Buyers opt in; the server sends order confirmation, receipt and dispatch templates.',
    module: 'R5',
  },
];

export const KILL_SWITCH_CATALOGUE: {
  key: KillSwitchKey;
  name: string;
  description: string;
  userMessage: string;
  proposed: boolean;
}[] = [
  {
    key: 'checkout',
    name: 'Checkout',
    description: 'No new orders or payments. Orders already paid are delivered as normal.',
    userMessage: 'Payments are paused for a short while. Please try again soon.',
    proposed: false,
  },
  {
    key: 'payouts',
    name: 'Payouts',
    description: 'No payout runs or retries. Balances keep growing; nothing is lost.',
    userMessage: 'Payouts are paused for a short while. Your earnings are safe.',
    proposed: false,
  },
  {
    key: 'signups',
    name: 'Sign-ups',
    description: 'No new accounts. Existing users still sign in.',
    userMessage: 'New sign-ups are paused for a short while. Please try again later.',
    proposed: false,
  },
  {
    key: 'publishing',
    name: 'Publishing',
    description: 'No product goes live (publish and republish). Drafts are kept.',
    userMessage: 'Publishing is paused for a short while. Your product is saved as a draft.',
    proposed: true,
  },
  {
    key: 'uploads',
    name: 'Uploads',
    description: 'No new product file uploads. Files already uploaded keep working.',
    userMessage: 'Uploads are paused for a short while. Your draft is saved; try again later.',
    proposed: true,
  },
];
