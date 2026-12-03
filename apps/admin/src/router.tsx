import type { ReactNode } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';

import { AppShell } from '@/components/AppShell';
import { NotFound, RequireSection, RequireSession } from '@/components/guards';
import type { AdminSection } from '@nexa/api-contract';
import { AuditLogPage } from '@/pages/AuditLogPage';
import { FlagsPage } from '@/pages/FlagsPage';
import { HomePage } from '@/pages/HomePage';
import { KillSwitchesPage } from '@/pages/KillSwitchesPage';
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
      { path: 'flags', element: section('flags', <FlagsPage />) },
      { path: 'kill-switches', element: section('kill_switches', <KillSwitchesPage />) },
      { path: 'audit-log', element: section('audit_log', <AuditLogPage />) },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
