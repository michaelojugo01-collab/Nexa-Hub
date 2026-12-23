import { Component, Suspense, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { LoadingRows } from '@/components/states';

/**
 * Pages are fetched when first opened. Loading rows while one arrives; if it can't be fetched (no
 * connection, or a new version of the panel is out and the old files are gone) reloading fixes it.
 * Moving to another page starts fresh (`key` in AppShell).
 */
export class PageLoader extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (this.state.failed) {
      return (
        <div
          className="flex flex-col items-center gap-3 p-16 text-center"
          role="alert"
          data-testid="page-failed">
          <h1 className="text-xl font-semibold text-text">This page didn’t open</h1>
          <p className="text-sm text-text-muted">
            Check your connection, then reload the panel. You may need to sign in again.
          </p>
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      );
    }
    return (
      <Suspense fallback={<LoadingRows testId="page-loading" />}>{this.props.children}</Suspense>
    );
  }
}
