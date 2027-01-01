import { lazy, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';

import { AppShell } from '@/components/AppShell';
import { NotFound, RequireSection, RequireSession } from '@/components/guards';
import type { AdminSection } from '@nexa/api-contract';
import { HomePage } from '@/pages/HomePage';
import { SignInPage } from '@/pages/SignInPage';

/**
 * One file per page, fetched when it is first opened (audit F-02): the sign-in page doesn't wait for
 * the whole panel. `AppShell` shows the loading rows, and what to do if a file can't be fetched.
 */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(async () => ({ default: (await load())[name] }));
}

const adjustmentsPage = () => import('@/pages/AdjustmentsPage');
const AdjustmentDetailPage = page(adjustmentsPage, 'AdjustmentDetailPage');
const AdjustmentsPage = page(adjustmentsPage, 'AdjustmentsPage');
const AdminUsersPage = page(() => import('@/pages/AdminUsersPage'), 'AdminUsersPage');
const airdropsPage = () => import('@/pages/AirdropsPage');
const AirdropDetailPage = page(airdropsPage, 'AirdropDetailPage');
const AirdropsPage = page(airdropsPage, 'AirdropsPage');
const AuditLogPage = page(() => import('@/pages/AuditLogPage'), 'AuditLogPage');
const CampaignDetailPage = page(() => import('@/pages/CampaignDetailPage'), 'CampaignDetailPage');
const CampaignPostPage = page(() => import('@/pages/CampaignPostPage'), 'CampaignPostPage');
const EventDetailPage = page(() => import('@/pages/EventDetailPage'), 'EventDetailPage');
const EventsPage = page(() => import('@/pages/EventsPage'), 'EventsPage');
const CampaignsPage = page(() => import('@/pages/CampaignsPage'), 'CampaignsPage');
const campusesPage = () => import('@/pages/CampusesPage');
const CampusDetailPage = page(campusesPage, 'CampusDetailPage');
const CampusesPage = page(campusesPage, 'CampusesPage');
const ChallengeFormPage = page(() => import('@/pages/ChallengeFormPage'), 'ChallengeFormPage');
const challengesPage = () => import('@/pages/ChallengesPage');
const ChallengeDetailPage = page(challengesPage, 'ChallengeDetailPage');
const ChallengesPage = page(challengesPage, 'ChallengesPage');
const disputesPage = () => import('@/pages/DisputesPage');
const DisputeDetailPage = page(disputesPage, 'DisputeDetailPage');
const DisputesPage = page(disputesPage, 'DisputesPage');
const DiscoveryPage = page(() => import('@/pages/DiscoveryPage'), 'DiscoveryPage');
const FeaturedPage = page(() => import('@/pages/FeaturedPage'), 'FeaturedPage');
const FlagsPage = page(() => import('@/pages/FlagsPage'), 'FlagsPage');
const importsPage = () => import('@/pages/ImportsPage');
const ImportDetailPage = page(importsPage, 'ImportDetailPage');
const ImportsPage = page(importsPage, 'ImportsPage');
const KillSwitchesPage = page(() => import('@/pages/KillSwitchesPage'), 'KillSwitchesPage');
const kycPage = () => import('@/pages/KycPage');
const KycCasePage = page(kycPage, 'KycCasePage');
const KycPage = page(kycPage, 'KycPage');
const LeaderboardExclusionsPage = page(
  () => import('@/pages/LeaderboardExclusionsPage'),
  'LeaderboardExclusionsPage',
);
const ledgerPage = () => import('@/pages/LedgerPage');
const LedgerPage = page(ledgerPage, 'LedgerPage');
const LedgerPostingPage = page(ledgerPage, 'LedgerPostingPage');
const ListsPage = page(() => import('@/pages/ListsPage'), 'ListsPage');
const SubscriptionDetailPage = page(
  () => import('@/pages/MembershipsPage'),
  'SubscriptionDetailPage',
);
const moderationPage = () => import('@/pages/ModerationPage');
const ModerationItemPage = page(moderationPage, 'ModerationItemPage');
const ModerationPage = page(moderationPage, 'ModerationPage');
const earnersPage = () => import('@/pages/EarnersPage');
const EarnerDetailPage = page(earnersPage, 'EarnerDetailPage');
const EarnersPage = page(earnersPage, 'EarnersPage');
const serviceOrdersPage = () => import('@/pages/ServiceOrdersPage');
const ServiceOrderDetailPage = page(serviceOrdersPage, 'ServiceOrderDetailPage');
const ServiceOrdersPage = page(serviceOrdersPage, 'ServiceOrdersPage');
const physicalOrdersPage = () => import('@/pages/PhysicalOrdersPage');
const PhysicalOrderDetailPage = page(physicalOrdersPage, 'PhysicalOrderDetailPage');
const PhysicalOrdersPage = page(physicalOrdersPage, 'PhysicalOrdersPage');
const studentsPage = () => import('@/pages/StudentsPage');
const StudentCheckPage = page(studentsPage, 'StudentCheckPage');
const StudentsPage = page(studentsPage, 'StudentsPage');
const TipMessagesPage = page(() => import('@/pages/TipMessagesPage'), 'TipMessagesPage');
const payoutsPage = () => import('@/pages/PayoutsPage');
const PayoutDetailPage = page(payoutsPage, 'PayoutDetailPage');
const PayoutsPage = page(payoutsPage, 'PayoutsPage');
const AmbassadorsPage = page(() => import('@/pages/AmbassadorsPage'), 'AmbassadorsPage');
const referralReviewsPage = () => import('@/pages/ReferralReviewsPage');
const ReferralReviewPage = page(referralReviewsPage, 'ReferralReviewPage');
const ReferralReviewsPage = page(referralReviewsPage, 'ReferralReviewsPage');
const ReviewsPage = page(() => import('@/pages/ReviewsPage'), 'ReviewsPage');
const BadgesPage = page(() => import('@/pages/BadgesPage'), 'BadgesPage');
const RewardClaimsPage = page(() => import('@/pages/RewardClaimsPage'), 'RewardClaimsPage');
const reportsPage = () => import('@/pages/ReportsPage');
const ReportDetailPage = page(reportsPage, 'ReportDetailPage');
const ReportsPage = page(reportsPage, 'ReportsPage');
const UserDetailPage = page(() => import('@/pages/UserDetailPage'), 'UserDetailPage');
const UsersPage = page(() => import('@/pages/UsersPage'), 'UsersPage');

const section = (key: AdminSection, element: ReactNode) => (
  <RequireSection section={key}>{element}</RequireSection>
);

export const routes: RouteObject[] = [
  { path: '/sign-in', element: <SignInPage /> },
  {
    path: '/',
    element: (
      <RequireSession>
        <AppShell />
      </RequireSession>
    ),
    children: [
      { index: true, element: <HomePage /> },
      { path: 'users', element: section('users', <UsersPage />) },
      { path: 'users/:id', element: section('users', <UserDetailPage />) },
      { path: 'subscriptions/:id', element: section('users', <SubscriptionDetailPage />) },
      { path: 'moderation', element: section('moderation', <ModerationPage />) },
      { path: 'moderation/tip-messages', element: section('moderation', <TipMessagesPage />) },
      { path: 'moderation/:id', element: section('moderation', <ModerationItemPage />) },
      { path: 'reports', element: section('reports', <ReportsPage />) },
      { path: 'reports/:id', element: section('reports', <ReportDetailPage />) },
      { path: 'lists', element: section('lists', <ListsPage />) },
      { path: 'disputes', element: section('disputes', <DisputesPage />) },
      { path: 'disputes/:id', element: section('disputes', <DisputeDetailPage />) },
      { path: 'earners', element: section('earners', <EarnersPage />) },
      { path: 'earners/:id', element: section('earners', <EarnerDetailPage />) },
      { path: 'leaderboards', element: section('leaderboards', <LeaderboardExclusionsPage />) },
      { path: 'challenges', element: section('challenges', <ChallengesPage />) },
      { path: 'challenges/new', element: section('challenges', <ChallengeFormPage />) },
      { path: 'challenges/:id', element: section('challenges', <ChallengeDetailPage />) },
      { path: 'challenges/:id/edit', element: section('challenges', <ChallengeFormPage />) },
      { path: 'reward-claims', element: section('reward_claims', <RewardClaimsPage />) },
      { path: 'airdrops', element: section('airdrops', <AirdropsPage />) },
      { path: 'airdrops/:id', element: section('airdrops', <AirdropDetailPage />) },
      { path: 'campaigns', element: section('campaigns', <CampaignsPage />) },
      { path: 'campaigns/posts/:id', element: section('campaigns', <CampaignPostPage />) },
      { path: 'campaigns/:id', element: section('campaigns', <CampaignDetailPage />) },
      { path: 'events', element: section('events', <EventsPage />) },
      { path: 'events/:id', element: section('events', <EventDetailPage />) },
      { path: 'physical-orders', element: section('physical_orders', <PhysicalOrdersPage />) },
      {
        path: 'physical-orders/:id',
        element: section('physical_orders', <PhysicalOrderDetailPage />),
      },
      { path: 'reviews', element: section('reviews', <ReviewsPage />) },
      { path: 'badges', element: section('badges', <BadgesPage />) },
      { path: 'service-orders', element: section('service_orders', <ServiceOrdersPage />) },
      {
        path: 'service-orders/:id',
        element: section('service_orders', <ServiceOrderDetailPage />),
      },
      { path: 'kyc', element: section('kyc', <KycPage />) },
      { path: 'kyc/:id', element: section('kyc', <KycCasePage />) },
      { path: 'payouts', element: section('payouts', <PayoutsPage />) },
      { path: 'payouts/:id', element: section('payouts', <PayoutDetailPage />) },
      { path: 'ledger', element: section('ledger', <LedgerPage />) },
      { path: 'ledger/:id', element: section('ledger', <LedgerPostingPage />) },
      { path: 'adjustments', element: section('adjustments', <AdjustmentsPage />) },
      { path: 'adjustments/:id', element: section('adjustments', <AdjustmentDetailPage />) },
      { path: 'featured', element: section('featured', <FeaturedPage />) },
      { path: 'discovery', element: section('discovery', <DiscoveryPage />) },
      { path: 'referrals', element: section('referrals', <ReferralReviewsPage />) },
      { path: 'referrals/:id', element: section('referrals', <ReferralReviewPage />) },
      { path: 'ambassadors', element: section('ambassadors', <AmbassadorsPage />) },
      { path: 'imports', element: section('imports', <ImportsPage />) },
      { path: 'imports/:id', element: section('imports', <ImportDetailPage />) },
      { path: 'students', element: section('students', <StudentsPage />) },
      { path: 'students/:id', element: section('students', <StudentCheckPage />) },
      { path: 'campuses', element: section('campuses', <CampusesPage />) },
      { path: 'campuses/:id', element: section('campuses', <CampusDetailPage />) },
      { path: 'flags', element: section('flags', <FlagsPage />) },
      { path: 'kill-switches', element: section('kill_switches', <KillSwitchesPage />) },
      { path: 'audit-log', element: section('audit_log', <AuditLogPage />) },
      { path: 'admin-users', element: section('admin_users', <AdminUsersPage />) },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
