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
  Ticket,
  Trophy,
  UserCog,
  Users,
} from 'lucide-react';

type Section = { key: AdminSection; label: string; path: string; icon: LucideIcon };

/**
 * The sections this build of the panel knows, in sidebar groups (U-11). The server says which
 * ones the role can open (`me.sections`); unknown ones are skipped.
 */
export const SECTION_GROUPS: { title: string; sections: Section[] }[] = [
  {
    title: 'Overview',
    sections: [{ key: 'home', label: 'Home', path: '/', icon: Home }],
  },
  {
    title: 'People',
    sections: [
      { key: 'users', label: 'Users & sellers', path: '/users', icon: Users },
      { key: 'kyc', label: 'Identity checks', path: '/kyc', icon: BadgeCheck },
      { key: 'students', label: 'Student checks', path: '/students', icon: GraduationCap },
      { key: 'campuses', label: 'Campuses', path: '/campuses', icon: School },
      { key: 'ambassadors', label: 'Ambassadors', path: '/ambassadors', icon: GraduationCap },
      { key: 'referrals', label: 'Referral reviews', path: '/referrals', icon: Handshake },
    ],
  },
  {
    title: 'Trust and safety',
    sections: [
      { key: 'moderation', label: 'Moderation', path: '/moderation', icon: ShieldCheck },
      { key: 'reports', label: 'Reports', path: '/reports', icon: MessageSquareWarning },
      { key: 'lists', label: 'Lists', path: '/lists', icon: ListChecks },
      { key: 'disputes', label: 'Disputes', path: '/disputes', icon: Gavel },
      { key: 'reviews', label: 'Reviews', path: '/reviews', icon: MessageSquareText },
      { key: 'badges', label: 'Badges', path: '/badges', icon: Award },
    ],
  },
  {
    title: 'Orders and money',
    sections: [
      { key: 'physical_orders', label: 'Physical orders', path: '/physical-orders', icon: Package },
      { key: 'service_orders', label: 'Service orders', path: '/service-orders', icon: Briefcase },
      { key: 'payouts', label: 'Payouts', path: '/payouts', icon: Banknote },
      { key: 'ledger', label: 'Ledger', path: '/ledger', icon: BookOpen },
      { key: 'adjustments', label: 'Adjustments', path: '/adjustments', icon: Scale },
    ],
  },
  {
    title: 'Growth',
    sections: [
      { key: 'featured', label: 'Featured', path: '/featured', icon: Star },
      { key: 'discovery', label: 'Discovery', path: '/discovery', icon: Compass },
      { key: 'campaigns', label: 'Campaigns', path: '/campaigns', icon: Megaphone },
      { key: 'events', label: 'Events', path: '/events', icon: Ticket },
      { key: 'challenges', label: 'Challenges', path: '/challenges', icon: Trophy },
      { key: 'reward_claims', label: 'Reward claims', path: '/reward-claims', icon: Shirt },
      { key: 'airdrops', label: 'Airdrops', path: '/airdrops', icon: Gift },
      { key: 'earners', label: 'Earner levels', path: '/earners', icon: Award },
      {
        key: 'leaderboards',
        label: 'Leaderboards',
        path: '/leaderboards',
        icon: ChartNoAxesColumn,
      },
    ],
  },
  {
    title: 'System',
    sections: [
      { key: 'imports', label: 'Imports', path: '/imports', icon: FileUp },
      { key: 'flags', label: 'Feature flags', path: '/flags', icon: Flag },
      { key: 'kill_switches', label: 'Kill switches', path: '/kill-switches', icon: Power },
      { key: 'audit_log', label: 'Audit log', path: '/audit-log', icon: ScrollText },
      { key: 'admin_users', label: 'Admin users', path: '/admin-users', icon: UserCog },
    ],
  },
];

/** Every section, in the same order. */
export const SECTIONS: Section[] = SECTION_GROUPS.flatMap((g) => g.sections);

export function visibleSections(allowed: readonly AdminSection[]) {
  return SECTIONS.filter((s) => allowed.includes(s.key));
}

/** The groups with only the sections this role can open; a group with none isn't drawn. */
export function visibleGroups(allowed: readonly AdminSection[]) {
  return SECTION_GROUPS.map((g) => ({
    ...g,
    sections: g.sections.filter((s) => allowed.includes(s.key)),
  })).filter((g) => g.sections.length > 0);
}

export function hasPermission(
  me: { permissions: readonly AdminPermission[] } | undefined,
  p: AdminPermission,
) {
  return !!me?.permissions.includes(p);
}
