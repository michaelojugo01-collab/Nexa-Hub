import { router, type ErrorBoundaryProps } from 'expo-router';
import { Component, useEffect, type ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button, ErrorState, Screen } from '@/components';
import { reportCrash } from '@/lib/crash-reports';
import { logger } from '@/lib/logger';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { crashCopy as copy } from './copy';

/** What a person sees instead of a blank app. The error itself is never shown. */
function CrashScreen({ onRetry, onHome }: { onRetry: () => void; onHome?: () => void }) {
  return (
    <Screen
      edges={['top', 'bottom']}
      testID="crash-screen"
      footer={
        <>
          <Button label={copy.retry} fullWidth onPress={onRetry} testID="crash-retry" />
          {onHome ? (
            <Button
              label={copy.home}
              variant="ghost"
              fullWidth
              onPress={onHome}
              testID="crash-home"
            />
          ) : null}
        </>
      }>
      <ErrorState title={copy.title} message={copy.body} className="flex-1" testID="crash-state" />
    </Screen>
  );
}

/**
 * Around every screen of the root navigator (`screenLayout`): an error while drawing one screen
 * shows the crash page there, and navigation still works, so Home is one tap away.
 */
export class CrashBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    logger.warn('A screen crashed', error);
    // After this turn, so the report has the new screen's route, not the one before it.
    setTimeout(() => reportCrash(error, 'screen'), 0);
  }

  private retry = () => this.setState({ failed: false });

  private home = () => {
    router.replace('/');
    this.retry();
  };

  override render() {
    if (!this.state.failed) return this.props.children;
    return <CrashScreen onRetry={this.retry} onHome={this.home} />;
  }
}

/** The last net (exported by the root layout): the app's own frame crashed, so no navigation. */
export function RootCrashScreen({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => reportCrash(error, 'app'), [error]);
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <CrashScreen onRetry={() => void retry()} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
