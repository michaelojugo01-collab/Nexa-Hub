import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { mockOnboarding } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { logout } from '@/lib/auth/session';
import { useGuidance } from '@/lib/guidance/store';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

import { DEV_PEOPLE, devSwitchTo, newMockPhone } from './dev-sign-in';
import { FunnelTimer, GuidanceQueue } from './OnboardingInsights';

/** Onboarding screens a signed-in person can be sent back to (UI flow only, not access). */
const ONBOARDING_JUMPS = [
  { id: 'intent', label: 'What brings you', path: '/intent' },
  { id: 'username', label: 'Name and username', path: '/username' },
  { id: 'interests', label: 'Interests', path: '/interests' },
] as const;

/**
 * Onboarding Phase 5: replay any part of onboarding on this phone without reinstalling.
 * Mock mode only. It changes the mock server's onboarding state and this phone's tips; it
 * never ticks checklist items (those come from store, product and payout state).
 */
export function OnboardingDevTools() {
  const user = useAuthStore((s) => s.user);
  const [busy, setBusy] = useState<string | null>(null);
  if (!mockOnboarding) return null;

  const run = async (id: string, work: () => Promise<void>) => {
    setBusy(id);
    try {
      await work();
    } catch {
      toast.show('That didn’t work. Try again.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const reset = () =>
    run('reset', async () => {
      if (!user) return;
      await mockOnboarding!.resetUser(user.id);
      useGuidance.getState().resetLocal();
      useGuidance.getState().resetSession();
      await queryClient.invalidateQueries({ queryKey: queryKeys.onboarding });
      toast.show('Onboarding starts over: cards, tips and sheets will show again', 'success');
    });

  /** Back into the onboarding stack: the route guards show it while `onboarding` is on. */
  const jump = (path: Href) => {
    useAuthStore.setState({ onboarding: true });
    setTimeout(() => router.replace(path), 0);
  };

  const toWelcome = () =>
    run('welcome', async () => {
      await logout();
      router.replace('/welcome');
    });

  const switchTo = (id: string, phone: string | null) =>
    run(`switch-${id}`, async () => {
      await devSwitchTo(phone ?? newMockPhone());
      router.replace('/');
    });

  return (
    <Card flush className="px-4" testID="dev-onboarding-tools">
      <Text className="pt-3 text-sm font-display text-text">Onboarding (Phase 5)</Text>
      <Text className="pt-2 text-xs text-text-muted">
        Replay onboarding without reinstalling. Checklist ticks stay: they come from your store,
        products and payouts.
      </Text>

      {user ? (
        <View className="gap-2 pt-3">
          <Text className="text-xs font-display text-text-muted">This person</Text>
          <View className="flex-row flex-wrap gap-2">
            <Button
              label="Reset onboarding"
              size="sm"
              variant="secondary"
              loading={busy === 'reset'}
              onPress={reset}
              testID="dev-onboarding-reset"
            />
          </View>
        </View>
      ) : null}

      <View className="gap-2 pt-3">
        <Text className="text-xs font-display text-text-muted">Jump to a step</Text>
        <View className="flex-row flex-wrap gap-2">
          <Button
            label="Welcome (signs out)"
            size="sm"
            variant="secondary"
            loading={busy === 'welcome'}
            onPress={toWelcome}
            testID="dev-onboarding-jump-welcome"
          />
          {user
            ? ONBOARDING_JUMPS.map((j) => (
                <Button
                  key={j.id}
                  label={j.label}
                  size="sm"
                  variant="secondary"
                  onPress={() => jump(j.path)}
                  testID={`dev-onboarding-jump-${j.id}`}
                />
              ))
            : null}
          {user ? (
            <Button
              label="Launch your store"
              size="sm"
              variant="secondary"
              onPress={() => router.push('/seller/launch')}
              testID="dev-onboarding-jump-launch"
            />
          ) : null}
        </View>
      </View>

      <View className="gap-2 pt-3">
        <Text className="text-xs font-display text-text-muted">Switch person</Text>
        <View className="flex-row flex-wrap gap-2">
          {DEV_PEOPLE.map((p) => (
            <Button
              key={p.id}
              label={p.label}
              size="sm"
              variant="secondary"
              loading={busy === `switch-${p.id}`}
              disabled={busy !== null && busy !== `switch-${p.id}`}
              onPress={() => switchTo(p.id, p.phone)}
              testID={`dev-onboarding-switch-${p.id}`}
            />
          ))}
        </View>
      </View>

      <GuidanceQueue />
      <View className="pb-3">
        <FunnelTimer />
      </View>
    </Card>
  );
}
