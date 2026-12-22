import type { AdminPermission, AdminSection } from '@nexa/api-contract';
import {
  Award,
  Briefcase,
  BadgeCheck,
  Banknote,
  BookOpen,
  ChartNoAxesColumn,
  FileUp,
  Flag,
  Gavel,
  GraduationCap,
  Handshake,
  Gift,
  Home,
  ListChecks,
  Compass,
  type LucideIcon,
  Megaphone,
  MessageSquareText,
  MessageSquareWarning,
  Package,
  Power,
  Scale,
  School,
  ScrollText,
  ShieldCheck,
  Shirt,
  Star,
  Trophy,
  UserCog,
  Users,
} from 'lucide-react';

/**
 * The sections this build of the panel knows, in sidebar order. The server says which ones
 * the role can open (`me.sections`); unknown ones are skipped.
 */
export const SECTIONS: { key: AdminSection; label: string; path: string; icon: LucideIcon }[] = [
  { key: 'home', label: 'Home', path: '/', icon: Home },
  { key: 'users', label: 'Users & sellers', path: '/users', icon: Users },
  { key: 'moderation', label: 'Moderation', path: '/moderation', icon: ShieldCheck },
  { key: 'reports', label: 'Reports', path: '/reports', icon: MessageSquareWarning },
  { key: 'lists', label: 'Lists', path: '/lists', icon: ListChecks },
  { key: 'disputes', label: 'Disputes', path: '/disputes', icon: Gavel },
  { key: 'physical_orders', label: 'Physical orders', path: '/physical-orders', icon: Package },
  { key: 'reviews', label: 'Reviews', path: '/reviews', icon: MessageSquareText },
  { key: 'badges', label: 'Badges', path: '/badges', icon: Award },
  { key: 'service_orders', label: 'Service orders', path: '/service-orders', icon: Briefcase },
  { key: 'kyc', label: 'Identity checks', path: '/kyc', icon: BadgeCheck },
  { key: 'payouts', label: 'Payouts', path: '/payouts', icon: Banknote },
  { key: 'earners', label: 'Earner levels', path: '/earners', icon: Award },
  { key: 'leaderboards', label: 'Leaderboards', path: '/leaderboards', icon: ChartNoAxesColumn },
  { key: 'challenges', label: 'Challenges', path: '/challenges', icon: Trophy },
  { key: 'reward_claims', label: 'Reward claims', path: '/reward-claims', icon: Shirt },
  { key: 'airdrops', label: 'Airdrops', path: '/airdrops', icon: Gift },
  { key: 'campaigns', label: 'Campaigns', path: '/campaigns', icon: Megaphone },
  { key: 'ledger', label: 'Ledger', path: '/ledger', icon: BookOpen },
  { key: 'adjustments', label: 'Adjustments', path: '/adjustments', icon: Scale },
  { key: 'featured', label: 'Featured', path: '/featured', icon: Star },
  { key: 'discovery', label: 'Discovery', path: '/discovery', icon: Compass },
  { key: 'referrals', label: 'Referral reviews', path: '/referrals', icon: Handshake },
  { key: 'ambassadors', label: 'Ambassadors', path: '/ambassadors', icon: GraduationCap },
  { key: 'imports', label: 'Imports', path: '/imports', icon: FileUp },
  { key: 'students', label: 'Student checks', path: '/students', icon: GraduationCap },
  { key: 'campuses', label: 'Campuses', path: '/campuses', icon: School },
  { key: 'flags', label: 'Feature flags', path: '/flags', icon: Flag },
  { key: 'kill_switches', label: 'Kill switches', path: '/kill-switches', icon: Power },
  { key: 'audit_log', label: 'Audit log', path: '/audit-log', icon: ScrollText },
  { key: 'admin_users', label: 'Admin users', path: '/admin-users', icon: UserCog },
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
