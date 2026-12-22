import { router } from 'expo-router';
import { View } from 'react-native';

import { AccentText, AccentWordmark, Button, Text } from '@/components';
import { useFunnelStep } from '@/features/onboarding/use-funnel-step';
import { config } from '@/lib/config';
import { useAuthStore, type SignOutReason } from '@/stores/auth-store';
import { guestCopy } from '@/features/guest/copy';
import { useGuestStore } from '@/features/guest/guest-store';

import { AuthScreen } from './AuthScreen';
import { startAuth } from './start-auth';
import { InlineNotice } from './InlineNotice';

const signOutMessages: Partial<Record<SignOutReason, string>> = {
  expired: 'Your session ended. Please sign in again.',
  deleted:
    'Your account is deactivated and will be deleted in 30 days. To keep it, sign in and tap Cancel deletion.',
  locked: 'Too many wrong PIN attempts. Please sign in again.',
};

export function WelcomeScreen() {
  useFunnelStep('welcome');
  const reason = useAuthStore((s) => s.lastSignOutReason);
  const notice = reason ? signOutMessages[reason] : undefined;

  const start = startAuth;
  // Value first: look at Home, Discover, stores and products; sign up only when it's needed.
  const lookAround = () => {
    useGuestStore.getState().setBrowsing(true);
    // After the route guard lets the tabs in (next tick).
    setTimeout(() => router.replace('/'), 0);
  };

  return (
    <AuthScreen
      testID="welcome-screen"
      footer={
        <>
          <Button
            label="Get started"
            onPress={() => start('signup')}
            testID="welcome-get-started"
          />
          <Button
            label="I already have an account"
            variant="secondary"
            onPress={() => start('signin')}
            testID="welcome-sign-in"
          />
          <Button
            label={guestCopy.welcome.lookAround}
            variant="ghost"
            onPress={lookAround}
            testID="welcome-look-around"
          />
        </>
      }>
      {config.devTools ? (
        <View className="items-end pt-2">
          <Button
            label="Dev settings"
            variant="ghost"
            size="sm"
            onPress={() => router.push('/dev/settings')}
            testID="welcome-dev-settings"
          />
        </View>
      ) : null}
      <View className="flex-1 justify-end gap-8 pb-4 pt-16">
        <AccentWordmark testID="welcome-wordmark" />
        <View className="gap-3">
          <AccentText place="welcome" size="accent" accessibilityRole="header">
            Sell Anything. Earn Your Freedom
          </AccentText>
          <Text className="text-body-lg text-text-muted">
            Buy from and sell to Nigerian creators, students and small businesses.
          </Text>
        </View>
        {notice ? <InlineNotice tone="info" message={notice} testID="welcome-notice" /> : null}
      </View>
    </AuthScreen>
  );
}
