import type { ReactNode } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';

import { AppShell } from '@/components/AppShell';
import { NotFound, RequireSection, RequireSession } from '@/components/guards';
import type { AdminSection } from '@nexa/api-contract';
import { AdjustmentDetailPage, AdjustmentsPage } from '@/pages/AdjustmentsPage';
import { AdminUsersPage } from '@/pages/AdminUsersPage';
import { AuditLogPage } from '@/pages/AuditLogPage';
import { DisputeDetailPage, DisputesPage } from '@/pages/DisputesPage';
import { FeaturedPage } from '@/pages/FeaturedPage';
import { FlagsPage } from '@/pages/FlagsPage';
import { HomePage } from '@/pages/HomePage';
import { KillSwitchesPage } from '@/pages/KillSwitchesPage';
import { KycCasePage, KycPage } from '@/pages/KycPage';
import { LedgerPage, LedgerPostingPage } from '@/pages/LedgerPage';
import { ListsPage } from '@/pages/ListsPage';
import { ModerationItemPage, ModerationPage } from '@/pages/ModerationPage';
import { PayoutDetailPage, PayoutsPage } from '@/pages/PayoutsPage';
import { AmbassadorsPage } from '@/pages/AmbassadorsPage';
import { ReferralReviewPage, ReferralReviewsPage } from '@/pages/ReferralReviewsPage';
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
      { path: 'moderation', element: section('moderation', <ModerationPage />) },
      { path: 'moderation/:id', element: section('moderation', <ModerationItemPage />) },
      { path: 'reports', element: section('reports', <ReportsPage />) },
      { path: 'reports/:id', element: section('reports', <ReportDetailPage />) },
      { path: 'lists', element: section('lists', <ListsPage />) },
      { path: 'disputes', element: section('disputes', <DisputesPage />) },
      { path: 'disputes/:id', element: section('disputes', <DisputeDetailPage />) },
      { path: 'kyc', element: section('kyc', <KycPage />) },
      { path: 'kyc/:id', element: section('kyc', <KycCasePage />) },
      { path: 'payouts', element: section('payouts', <PayoutsPage />) },
      { path: 'payouts/:id', element: section('payouts', <PayoutDetailPage />) },
      { path: 'ledger', element: section('ledger', <LedgerPage />) },
      { path: 'ledger/:id', element: section('ledger', <LedgerPostingPage />) },
      { path: 'adjustments', element: section('adjustments', <AdjustmentsPage />) },
      { path: 'adjustments/:id', element: section('adjustments', <AdjustmentDetailPage />) },
      { path: 'featured', element: section('featured', <FeaturedPage />) },
      { path: 'referrals', element: section('referrals', <ReferralReviewsPage />) },
      { path: 'referrals/:id', element: section('referrals', <ReferralReviewPage />) },
      { path: 'ambassadors', element: section('ambassadors', <AmbassadorsPage />) },
      { path: 'flags', element: section('flags', <FlagsPage />) },
      { path: 'kill-switches', element: section('kill_switches', <KillSwitchesPage />) },
      { path: 'audit-log', element: section('audit_log', <AuditLogPage />) },
      { path: 'admin-users', element: section('admin_users', <AdminUsersPage />) },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
