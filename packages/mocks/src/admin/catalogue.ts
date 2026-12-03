import type { AdminPermission, AdminRole, AdminSection, KillSwitchKey } from '@nexa/api-contract';

/**
 * The permission matrix (F12, the owner approved the proposal of 2026-12-03). The SERVER
 * enforces it on every call; the panel only reads `permissions` to hide what it can't use.
 * Parts A and B; Part C adds its own.
 */
export const ROLE_PERMISSIONS: Record<AdminRole, readonly AdminPermission[]> = {
  support: [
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
  ],
  moderator: [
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
  ],
  finance: [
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
  ],
  super_admin: [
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
  ],
};

/** Sections built so far (Parts A and B, F13 KYC), in sidebar order, per role. */
export const ROLE_SECTIONS: Record<AdminRole, readonly AdminSection[]> = {
  support: ['home', 'users', 'reports', 'lists', 'disputes', 'flags', 'kill_switches', 'audit_log'],
  moderator: [
    'home',
    'users',
    'moderation',
    'reports',
    'lists',
    'disputes',
    'flags',
    'kill_switches',
    'audit_log',
  ],
  finance: ['home', 'users', 'disputes', 'kyc', 'flags', 'kill_switches', 'audit_log'],
  super_admin: [
    'home',
    'users',
    'moderation',
    'reports',
    'lists',
    'disputes',
    'kyc',
    'flags',
    'kill_switches',
    'audit_log',
  ],
};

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
    key: 'subscriptionsTab',
    name: 'Subscriptions',
    description: 'Library Subscriptions tab.',
    module: 'R3',
  },
  { key: 'tips', name: 'Tips', description: 'Tip notifications.', module: 'R1' },
  {
    key: 'memberships',
    name: 'Memberships',
    description: 'Broadcast channels, renewal and drop notifications.',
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
    description: 'Level-up notifications.',
    module: 'R12',
  },
  {
    key: 'leaderboards',
    name: 'Leaderboards',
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
