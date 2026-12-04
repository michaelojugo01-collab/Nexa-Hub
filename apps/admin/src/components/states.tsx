import { AlertTriangle, Inbox, WifiOff } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { errorMessage, isOffline } from '@/lib/errors';

export function LoadingRows({ rows = 8, testId }: { rows?: number; testId?: string }) {
  return (
    <div
      className="flex flex-col gap-2 p-4"
      data-testid={testId}
      aria-busy="true"
      aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
  testId,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 p-10 text-center" data-testid={testId}>
      <Inbox aria-hidden className="h-6 w-6 text-text-subtle" />
      <p className="text-base font-medium text-text">{title}</p>
      {body ? <p className="text-sm text-text-muted">{body}</p> : null}
      {action}
    </div>
  );
}

/** Error with Retry; the offline variant when there was no response at all. */
export function ErrorState({
  error,
  onRetry,
  testId,
}: {
  error: unknown;
  onRetry?: () => void;
  testId?: string;
}) {
  const offline = isOffline(error);
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-2 p-10 text-center"
      data-testid={testId}>
      {offline ? (
        <WifiOff aria-hidden className="h-6 w-6 text-text-subtle" />
      ) : (
        <AlertTriangle aria-hidden className="h-6 w-6 text-error" />
      )}
      <p className="text-base font-medium text-text">
        {offline ? 'You’re offline' : 'This didn’t load'}
      </p>
      <p className="text-sm text-text-muted">
        {offline ? 'Check your connection, then try again.' : errorMessage(error)}
      </p>
      {onRetry ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={onRetry}
          data-testid={testId && `${testId}-retry`}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/** A thin banner while the browser says it is offline. */
export function OfflineBanner() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  if (online) return null;
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="flex items-center gap-2 bg-warning-bg px-4 py-2 text-sm text-warning">
      <WifiOff aria-hidden className="h-4 w-4" /> You’re offline. Changes can’t be saved until you
      reconnect.
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-text">{title}</h1>
        {description ? <p className="text-sm text-text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}
