import type { AdminPermission, AdminSection } from '@nexa/api-contract';
import {
  BadgeCheck,
  Flag,
  Gavel,
  Home,
  ListChecks,
  type LucideIcon,
  MessageSquareWarning,
  Power,
  ScrollText,
  ShieldCheck,
  Users,
} from 'lucide-react';

/**
 * The sections this build of the panel knows, in sidebar order. The server says which ones
 * the role can open (`me.sections`); unknown ones are skipped. Part C adds its own.
 */
export const SECTIONS: { key: AdminSection; label: string; path: string; icon: LucideIcon }[] = [
  { key: 'home', label: 'Home', path: '/', icon: Home },
  { key: 'users', label: 'Users & sellers', path: '/users', icon: Users },
  { key: 'moderation', label: 'Moderation', path: '/moderation', icon: ShieldCheck },
  { key: 'reports', label: 'Reports', path: '/reports', icon: MessageSquareWarning },
  { key: 'lists', label: 'Lists', path: '/lists', icon: ListChecks },
  { key: 'disputes', label: 'Disputes', path: '/disputes', icon: Gavel },
  { key: 'kyc', label: 'Identity checks', path: '/kyc', icon: BadgeCheck },
  { key: 'flags', label: 'Feature flags', path: '/flags', icon: Flag },
  { key: 'kill_switches', label: 'Kill switches', path: '/kill-switches', icon: Power },
  { key: 'audit_log', label: 'Audit log', path: '/audit-log', icon: ScrollText },
];

export function visibleSections(allowed: readonly AdminSection[]) {
  return SECTIONS.filter((s) => allowed.includes(s.key));
}

export function hasPermission(
  me: { permissions: readonly AdminPermission[] } | undefined,
  p: AdminPermission,
) {
  return !!me?.permissions.includes(p);
}
