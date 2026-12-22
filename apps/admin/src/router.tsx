import type { ReactNode } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';

import { AppShell } from '@/components/AppShell';
import { NotFound, RequireSection, RequireSession } from '@/components/guards';
import type { AdminSection } from '@nexa/api-contract';
import { AdjustmentDetailPage, AdjustmentsPage } from '@/pages/AdjustmentsPage';
import { AdminUsersPage } from '@/pages/AdminUsersPage';
import { AirdropDetailPage, AirdropsPage } from '@/pages/AirdropsPage';
import { AuditLogPage } from '@/pages/AuditLogPage';
import { CampaignDetailPage } from '@/pages/CampaignDetailPage';
import { CampaignPostPage } from '@/pages/CampaignPostPage';
import { CampaignsPage } from '@/pages/CampaignsPage';
import { CampusDetailPage, CampusesPage } from '@/pages/CampusesPage';
import { ChallengeFormPage } from '@/pages/ChallengeFormPage';
import { ChallengeDetailPage, ChallengesPage } from '@/pages/ChallengesPage';
import { DisputeDetailPage, DisputesPage } from '@/pages/DisputesPage';
import { DiscoveryPage } from '@/pages/DiscoveryPage';
import { FeaturedPage } from '@/pages/FeaturedPage';
import { FlagsPage } from '@/pages/FlagsPage';
import { HomePage } from '@/pages/HomePage';
import { ImportDetailPage, ImportsPage } from '@/pages/ImportsPage';
import { KillSwitchesPage } from '@/pages/KillSwitchesPage';
import { KycCasePage, KycPage } from '@/pages/KycPage';
import { LeaderboardExclusionsPage } from '@/pages/LeaderboardExclusionsPage';
import { LedgerPage, LedgerPostingPage } from '@/pages/LedgerPage';
import { ListsPage } from '@/pages/ListsPage';
import { SubscriptionDetailPage } from '@/pages/MembershipsPage';
import { ModerationItemPage, ModerationPage } from '@/pages/ModerationPage';
import { EarnerDetailPage, EarnersPage } from '@/pages/EarnersPage';
import { ServiceOrderDetailPage, ServiceOrdersPage } from '@/pages/ServiceOrdersPage';
import { PhysicalOrderDetailPage, PhysicalOrdersPage } from '@/pages/PhysicalOrdersPage';
import { StudentCheckPage, StudentsPage } from '@/pages/StudentsPage';
import { TipMessagesPage } from '@/pages/TipMessagesPage';
import { PayoutDetailPage, PayoutsPage } from '@/pages/PayoutsPage';
import { AmbassadorsPage } from '@/pages/AmbassadorsPage';
import { ReferralReviewPage, ReferralReviewsPage } from '@/pages/ReferralReviewsPage';
import { ReviewsPage } from '@/pages/ReviewsPage';
import { BadgesPage } from '@/pages/BadgesPage';
import { RewardClaimsPage } from '@/pages/RewardClaimsPage';
import { ReportDetailPage, ReportsPage } from '@/pages/ReportsPage';
import { SignInPage } from '@/pages/SignInPage';
import { UserDetailPage } from '@/pages/UserDetailPage';
import { UsersPage } from '@/pages/UsersPage';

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
