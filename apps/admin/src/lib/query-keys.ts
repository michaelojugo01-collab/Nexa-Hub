import type {
  AdminDisputesQuery,
  AdminReportsQuery,
  AdminUsersQuery,
  AuditLogQuery,
  KycQuery,
  ModerationQuery,
  NameClaimsQuery,
  ReservedNamesQuery,
} from '@nexa/api-contract';

/** All admin query keys. Prefix ['admin'] is cleared on sign-out. */
export const queryKeys = {
  all: ['admin'] as const,
  me: ['admin', 'me'] as const,
  search: (q: string) => ['admin', 'search', q] as const,
  users: (query: AdminUsersQuery) => ['admin', 'users', 'list', query] as const,
  user: (id: string) => ['admin', 'users', 'detail', id] as const,
  flags: ['admin', 'flags'] as const,
  killSwitches: ['admin', 'kill-switches'] as const,
  audit: (query: AuditLogQuery) => ['admin', 'audit', query] as const,
  moderation: (query: ModerationQuery) => ['admin', 'moderation', 'list', query] as const,
  moderationItem: (id: string) => ['admin', 'moderation', 'detail', id] as const,
  reports: (query: AdminReportsQuery) => ['admin', 'reports', 'list', query] as const,
  report: (id: string) => ['admin', 'reports', 'detail', id] as const,
  prohibitedCategories: ['admin', 'lists', 'categories'] as const,
  keywords: ['admin', 'lists', 'keywords'] as const,
  reservedNames: (query: ReservedNamesQuery) => ['admin', 'lists', 'reserved', query] as const,
  nameClaims: (query: NameClaimsQuery) => ['admin', 'lists', 'claims', query] as const,
  disputes: (query: AdminDisputesQuery) => ['admin', 'disputes', 'list', query] as const,
  dispute: (id: string) => ['admin', 'disputes', 'detail', id] as const,
  kyc: (query: KycQuery) => ['admin', 'kyc', 'list', query] as const,
  kycCase: (id: string) => ['admin', 'kyc', 'detail', id] as const,
};
