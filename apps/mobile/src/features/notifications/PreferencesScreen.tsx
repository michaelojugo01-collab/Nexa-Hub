import Ionicons from '@expo/vector-icons/Ionicons';
import type { NotificationPreferences } from '@nexa/api-contract';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';

import { Button, Card, ErrorState, Screen, Skeleton, Text, Toggle } from '@/components';
import { checkoutCopy } from '@/features/physical-checkout/copy';
import { isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { openSystemSettings, usePushPermission } from './push-permission';
import { usePreferences, useUpdatePreferences } from './use-notifications';

/**
 * Profile → Notifications. Categories and channels come from the server (only modules that are
 * switched on, only the channels each category may use). Locked channels show why. A switch
 * saves at once and springs back if the server says no.
 */
export function PreferencesScreen() {
  const prefs = usePreferences();
  const update = useUpdatePreferences();
  const permission = usePushPermission((s) => s.status);
  const whatsappOn = useFeatureFlag('whatsappOrderMessages');

  useEffect(() => {
    void usePushPermission.getState().refresh();
  }, []);

  const p = prefs.data;
  return (
    <Screen padded={false} edges={['bottom']} testID="notification-prefs">
      <Stack.Screen options={{ title: copy.prefs.title }} />
      {!p ? (
        prefs.isPending ? (
          <View className="gap-3 px-5 py-4" testID="notification-prefs-loading">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </View>
        ) : (
          <ErrorState
            variant={isOfflineError(prefs.error) ? 'offline' : 'error'}
            message={isOfflineError(prefs.error) ? undefined : copy.prefs.error}
            onRetry={() => void prefs.refetch()}
            retrying={prefs.isRefetching}
            testID="notification-prefs-error"
          />
        )
      ) : (
        <ScrollView contentContainerClassName="gap-4 px-5 pt-4 pb-10">
          {permission === 'denied' ? (
            <Card className="gap-2 bg-warning-bg" testID="notification-prefs-off">
              <Text className="text-base font-display text-text">{copy.prefs.offTitle}</Text>
              <Text className="text-sm text-text">{copy.prefs.offBody}</Text>
              <Button
                label={copy.prefs.offAction}
                variant="secondary"
                size="sm"
                className="self-start"
                onPress={openSystemSettings}
                testID="notification-prefs-open-settings"
              />
            </Card>
          ) : null}

          <Card className="flex-row items-center gap-3">
            <View className="flex-1">
              <Text className="text-base font-display text-text">{copy.prefs.hideAmounts}</Text>
              <Text className="text-sm text-text-muted">{copy.prefs.hideAmountsBody}</Text>
            </View>
            <Toggle
              value={p.hideAmounts}
              onValueChange={(v) => update.mutate({ hideAmounts: v })}
              accessibilityLabel={copy.prefs.hideAmounts}
              testID="notification-prefs-hide-amounts"
            />
          </Card>

          {whatsappOn ? (
            <Card className="gap-2" testID="notification-prefs-whatsapp">
              <Text className="text-base font-display text-text">
                {checkoutCopy.orderUpdatesWhatsapp}
              </Text>
              <Text className="text-sm text-text-muted">{checkoutCopy.orderUpdatesHelp}</Text>
              <Button
                label={checkoutCopy.orderUpdatesTitle}
                variant="secondary"
                size="sm"
                className="self-start"
                onPress={() => router.push('/account/order-updates')}
                testID="notification-prefs-whatsapp-open"
              />
            </Card>
          ) : null}

          {p.categories.map((c) => (
            <CategoryCard key={c.category} category={c} onChange={update.mutate} />
          ))}
        </ScrollView>
      )}
    </Screen>
  );
}

function CategoryCard({
  category: c,
  onChange,
}: {
  category: NotificationPreferences['categories'][number];
  onChange: ReturnType<typeof useUpdatePreferences>['mutate'];
}) {
  const { colors } = useTheme();
  const words = copy.categories[c.category];
  const lockReasons = [...new Set(c.channels.filter((ch) => ch.locked).map((ch) => ch.lockReason))];
  return (
    <Card className="gap-2" testID={`notification-prefs-${c.category}`}>
      <Text className="text-base font-display text-text">{words.title}</Text>
      <Text className="text-sm text-text-muted">{words.body}</Text>
      {c.channels.map((ch) => {
        const id = `notification-prefs-${c.category}-${ch.channel}`;
        return (
          <View key={ch.channel} className="flex-row items-center gap-2 py-1">
            <Text className="flex-1 text-sm text-text">{copy.channels[ch.channel]}</Text>
            {ch.locked ? (
              <View
                className="flex-row items-center gap-1"
                accessible
                accessibilityLabel={`${copy.channels[ch.channel]}: ${copy.prefs.locked}. ${ch.lockReason ?? ''}`}
                testID={`${id}-locked`}>
                <Ionicons name="lock-closed" size={14} color={colors.textMuted} />
                <Text className="text-xs text-text-muted">{copy.prefs.locked}</Text>
              </View>
            ) : (
              <Toggle
                value={ch.enabled}
                onValueChange={(enabled) =>
                  onChange({ changes: [{ category: c.category, channel: ch.channel, enabled }] })
                }
                accessibilityLabel={`${words.title}: ${copy.channels[ch.channel]}`}
                testID={id}
              />
            )}
          </View>
        );
      })}
      {lockReasons.map((reason) => (
        <Text
          key={reason}
          className="text-xs text-text-muted"
          testID={`notification-prefs-${c.category}-reason`}>
          {reason}
        </Text>
      ))}
    </Card>
  );
}
