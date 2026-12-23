import { useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router';

import { EnvironmentBadge } from '@/components/EnvironmentBadge';
import { GlobalSearch } from '@/components/GlobalSearch';
import { PageLoader } from '@/components/PageLoader';
import { ErrorState, LoadingRows, OfflineBanner } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { cn } from '@/lib/cn';
import { ROLE_LABEL } from '@/lib/format';
import { visibleGroups } from '@/lib/sections';
import { signOut } from '@/lib/sign-out';
import { useIdleSignOut } from '@/lib/use-idle';
import { useMe } from '@/lib/use-me';

/** Sidebar (only the role's sections), search, role and environment badges, idle sign-out. */
export function AppShell() {
  const me = useMe();
  const location = useLocation();
  const queryClient = useQueryClient();
  const timeout = me.data?.idleTimeoutSec ?? 900;
  const idle = useIdleSignOut(timeout, () => void signOut(queryClient, 'idle'));

  if (me.isLoading) return <LoadingRows testId="shell-loading" />;
  if (!me.data)
    return <ErrorState error={me.error} onRetry={() => void me.refetch()} testId="shell-error" />;

  const groups = visibleGroups(me.data.sections);

  return (
    <div className="flex h-full overflow-hidden">
      <aside className="flex w-sidebar shrink-0 flex-col border-r border-border bg-surface-muted">
        <div className="flex items-center justify-between px-4 py-4">
          <span className="text-base font-semibold text-text">Nexa Admin</span>
          <EnvironmentBadge />
        </div>
        <nav
          aria-label="Sections"
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-6"
          data-testid="sidebar">
          {groups.map((g) => (
            <div key={g.title} role="group" aria-label={g.title} className="flex flex-col gap-0.5">
              <p aria-hidden className="px-3 pb-1 text-xs font-medium text-text-subtle">
                {g.title}
              </p>
              {g.sections.map((s) => (
                <NavLink
                  key={s.key}
                  to={s.path}
                  end={s.path === '/'}
                  data-testid={`nav-${s.key}`}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2 rounded-md px-3 py-2 text-sm text-text-muted hover:bg-surface hover:text-text',
                      isActive && 'bg-surface font-medium text-text',
                    )
                  }>
                  <s.icon aria-hidden className="h-4 w-4" />
                  {s.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />
        <header className="flex items-center justify-between gap-4 border-b border-border bg-surface px-6 py-3">
          <GlobalSearch />
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-end">
              <span className="text-sm font-medium text-text" data-testid="me-name">
                {me.data.name}
              </span>
              <span className="text-xs text-text-muted">{me.data.email}</span>
            </div>
            <Badge variant="strong" data-testid="role-badge">
              {ROLE_LABEL[me.data.role]}
            </Badge>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void signOut(queryClient)}
              data-testid="sign-out">
              <LogOut aria-hidden className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto bg-bg">
          <div className="mx-auto flex max-w-content flex-col gap-6 p-6">
            <PageLoader key={location.pathname}>
              <Outlet />
            </PageLoader>
          </div>
        </main>
      </div>

      <Dialog open={idle.secondsLeft !== null}>
        <DialogContent
          title="Still there?"
          description={`For safety you’ll be signed out in ${idle.secondsLeft ?? 0} seconds.`}
          testId="idle-warning">
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => void signOut(queryClient)}>
              Sign out now
            </Button>
            <Button onClick={idle.stillHere} data-testid="idle-stay">
              Stay signed in
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
