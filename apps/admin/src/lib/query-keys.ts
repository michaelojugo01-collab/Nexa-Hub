import type { AdminUsersQuery, AuditLogQuery } from '@nexa/api-contract';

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
};
