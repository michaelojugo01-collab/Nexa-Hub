import type { AdminSection } from '@nexa/api-contract';
import { ShieldOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';

import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/session';
import { useMe } from '@/lib/use-me';

/** No session → sign-in, remembering where to come back to. */
export function RequireSession({ children }: { children: ReactNode }) {
  const { token } = useSession();
  const location = useLocation();
  if (!token) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/sign-in?next=${encodeURIComponent(next)}`} replace />;
  }
  return children;
}

/** Opened by link without the role: say so. (The server refuses the data anyway.) */
export function RequireSection({
  section,
  children,
}: {
  section: AdminSection;
  children: ReactNode;
}) {
  const me = useMe();
  if (me.data && !me.data.sections.includes(section)) return <NotAllowed />;
  return children;
}

export function NotAllowed({ message }: { message?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 p-16 text-center" data-testid="not-allowed">
      <ShieldOff aria-hidden className="h-8 w-8 text-text-subtle" />
      <h1 className="text-xl font-semibold text-text">Your role can’t open this</h1>
      <p className="text-sm text-text-muted">
        {message ?? 'Ask a super-admin if you need it for your work.'}
      </p>
      <Button asChild variant="secondary">
        <Link to="/">Back to Home</Link>
      </Button>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="flex flex-col items-center gap-3 p-16 text-center" data-testid="not-found">
      <h1 className="text-xl font-semibold text-text">Page not found</h1>
      <Button asChild variant="secondary">
        <Link to="/">Back to Home</Link>
      </Button>
    </div>
  );
}
