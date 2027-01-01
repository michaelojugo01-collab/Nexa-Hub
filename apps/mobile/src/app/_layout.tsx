import '../global.css';
import '../theme/interop';

import { themes } from '@nexa/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ToastHost } from '@/components';
import { queryClient, wireQueryManagers } from '@/lib/api/query-client';
import { watchForCrashes } from '@/lib/crash-reports';
import { restoreSession } from '@/lib/auth/session';
import { useAuthStore } from '@/stores/auth-store';
import { CrashBoundary, RootCrashScreen } from '@/features/crash/CrashBoundary';
import { CrashRoute } from '@/features/crash/CrashRoute';
import { LegalGate } from '@/features/legal/LegalGate';
import { LockScreen } from '@/features/lock/LockScreen';
import { OrderWatcher } from '@/features/checkout/OrderWatcher';
import { NotificationHost } from '@/features/notifications/NotificationHost';
import { AppStatusGate } from '@/features/app-status/AppStatusGate';
import { FlagsSync } from '@/features/flags/FlagsSync';
import { GuidanceHost } from '@/features/guidance/GuidanceHost';
import { useGuestStore } from '@/features/guest/guest-store';
import { DoorKeeper } from '@/features/events/door/DoorKeeper';
import { LevelUpHost } from '@/features/earner/LevelUpHost';
import { ReturnToHandler } from '@/features/guest/ReturnToHandler';
import { SignUpPromptSheet } from '@/features/guest/SignUpPromptSheet';
import { LibrarySync } from '@/features/library/LibrarySync';
import { UploadResumer } from '@/features/products/upload/UploadResumer';
import { useAppLock } from '@/features/lock/use-app-lock';
import { isClosed, useAppStatus } from '@/stores/app-status-store';
import { useLockStore } from '@/stores/lock-store';
import { ThemeProvider, useResolvedThemeName } from '@/theme/ThemeProvider';
import { stackOptions } from '@/theme/stack-options';
import { useAppFonts } from '@/theme/use-app-fonts';
import { config } from '@/lib/config';
import { exposeWebNavigation } from '@/mocks/web-navigate';
import { startEventQueue } from '@/lib/events/queue';
import { hydrateAttribution } from '@/features/attribution/attribution-store';

watchForCrashes();
wireQueryManagers();
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export { RootCrashScreen as ErrorBoundary };

export default function RootLayout() {
  const status = useAuthStore((s) => s.status);
  const onboarding = useAuthStore((s) => s.onboarding);
  const guest = useGuestStore((s) => s.browsing);
  const locked = useLockStore((s) => s.locked);
  const closed = useAppStatus(isClosed);
  const themeName = useResolvedThemeName();
  useAppLock();
  const fontsReady = useAppFonts();

  useEffect(() => {
    void restoreSession();
  }, []);

  // F11: behaviour events go out in batches (and wait on the phone while offline).
  useEffect(() => startEventQueue(), []);
  // R6: the last tagged link click, kept across restarts.
  useEffect(() => void hydrateAttribution(), []);
  useEffect(() => exposeWebNavigation(), []);

  useEffect(() => {
    if (status !== 'restoring' && fontsReady) void SplashScreen.hideAsync().catch(() => undefined);
  }, [status, fontsReady]);

  if (status === 'restoring' || !fontsReady) return null; // native splash stays up

  const signedIn = status === 'signedIn';

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <ThemeProvider>
            <StatusBar style={themeName === 'dark' ? 'light' : 'dark'} />
            <GuidanceHost>
              <Stack
                screenLayout={({ children }) => <CrashBoundary>{children}</CrashBoundary>}
                screenOptions={{
                  ...stackOptions(themes[themeName]),
                  headerShown: false,
                }}>
                {/* The tabs: signed in, or a guest looking around (sign-up asked on Buy, Follow…). */}
                <Stack.Protected guard={(signedIn && !onboarding) || (!signedIn && guest)}>
                  <Stack.Screen name="(tabs)" />
                </Stack.Protected>
                <Stack.Protected guard={signedIn && !onboarding}>
                  <Stack.Screen name="account" />
                  <Stack.Screen name="seller" />
                  <Stack.Screen name="library" />
                  <Stack.Screen name="checkout" />
                  <Stack.Screen name="cart" />
                  <Stack.Screen name="orders" />
                  <Stack.Screen name="disputes" />
                  <Stack.Screen name="notifications" />
                  <Stack.Screen name="chat" />
                  {/* R3: Manage a membership (behind `memberships`). */}
                  <Stack.Screen name="memberships" />
                  {/* R3: broadcast channels, read only (behind `broadcast`). */}
                  <Stack.Screen name="channels" />
                  {/* R15: my tickets, checkout and sending one (behind `events`). */}
                  <Stack.Screen name="tickets" />
                </Stack.Protected>
                {/* Public pages from links: open signed out too, but not in the middle of onboarding. */}
                <Stack.Protected guard={!(signedIn && onboarding)}>
                  <Stack.Screen name="store/[slug]" />
                  <Stack.Screen name="[slug]" />
                  <Stack.Screen name="product/[store]/[product]" />
                  {/* R1: bundle pages and Top supporters (behind their flags). */}
                  <Stack.Screen name="bundle/[store]/[bundle]" />
                  <Stack.Screen name="supporters/[slug]" />
                  {/* R11: every review of a product or store (behind `reviews`). */}
                  <Stack.Screen name="reviews/[kind]/[id]" />
                  <Stack.Screen name="user/[username]" />
                  <Stack.Screen name="search" />
                  {/* R7: guests browse a campus too (behind `studentMarketplace`). */}
                  <Stack.Screen name="student-marketplace" />
                  <Stack.Screen name="category/[slug]" />
                  <Stack.Screen name="discover/[list]" />
                  {/* R3: a post; the server decides what this viewer sees (public ones for guests). */}
                  <Stack.Screen name="posts" />
                  {/* R12: leaderboards (behind `earnerLeaderboards`); guests can look too. */}
                  <Stack.Screen name="leaderboards" />
                  {/* R14: Get paid to post (behind `campaigns`); guests can look, joining asks. */}
                  <Stack.Screen name="campaigns" />
                  {/* R15: events are public; a ticket sent to you asks to sign in first. */}
                  <Stack.Screen name="events" />
                  <Stack.Screen name="ticket-transfers" />
                </Stack.Protected>
                {/* F13: legal documents open anywhere (sign-up shows them before an account exists). */}
                <Stack.Screen name="legal/[id]" />
                <Stack.Protected guard={signedIn && onboarding}>
                  <Stack.Screen name="(onboarding)" />
                </Stack.Protected>
                <Stack.Protected guard={!signedIn}>
                  <Stack.Screen name="(auth)" />
                </Stack.Protected>
                {/* F10: the list benchmark also runs in mock preview builds (release JS). */}
                <Stack.Protected guard={__DEV__ || config.useMocks}>
                  <Stack.Screen
                    name="dev/list-benchmark"
                    options={{ headerShown: true, title: 'List benchmark' }}
                  />
                </Stack.Protected>
                <Stack.Protected guard={config.devTools}>
                  <Stack.Screen
                    name="dev/components"
                    options={{ headerShown: true, title: 'Components' }}
                  />
                  <Stack.Screen
                    name="dev/settings"
                    options={{ headerShown: true, title: 'Dev settings' }}
                  />
                  <Stack.Screen
                    name="dev/api"
                    options={{ headerShown: true, title: 'Mock or real API' }}
                  />
                  <Stack.Screen
                    name="dev/notifications"
                    options={{ headerShown: true, title: 'Notification log' }}
                  />
                </Stack.Protected>
              </Stack>
            </GuidanceHost>
            <FlagsSync />
            <CrashRoute />
            <ReturnToHandler />
            {!signedIn ? <SignUpPromptSheet /> : null}
            {signedIn && !onboarding ? <UploadResumer /> : null}
            {signedIn && !onboarding ? <LibrarySync /> : null}
            {signedIn && !onboarding ? <OrderWatcher /> : null}
            {signedIn && !onboarding ? <NotificationHost /> : null}
            {signedIn && !onboarding ? <DoorKeeper /> : null}
            {signedIn && !onboarding ? <LevelUpHost /> : null}
            {signedIn && !onboarding ? <LegalGate /> : null}
            {/* Not under the maintenance page: it would ask for a fingerprint nobody can see why. */}
            {signedIn && locked && !closed ? <LockScreen /> : null}
            <AppStatusGate />
            {/* A message could show private words over the lock. */}
            {signedIn && locked ? null : <ToastHost />}
          </ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
