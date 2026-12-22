import { router, Stack } from 'expo-router';
import { Switch, View } from 'react-native';

import { Button, Card, ErrorState, Screen, Skeleton, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { formatLegalDate } from '@/features/legal/use-legal';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';
import { ExplainerSheet } from '@/features/guidance/ExplainerSheet';
import { useFeatureFlag } from '@/lib/flags';
import { useState } from 'react';

import { copy } from './copy';
import { useConsents, useUpdateConsent } from './use-privacy';

/** /account/consents — marketing and personalisation, off until the user turns them on. */
export function ConsentsScreen() {
  const consents = useConsents();
  const update = useUpdateConsent();
  const { colors } = useTheme();
  const feedOn = useFeatureFlag('forYouFeed');
  const [explainer, setExplainer] = useState(false);

  return (
    <Screen scroll padded={false} edges={[]} testID="consents-screen">
      <Stack.Screen options={{ title: copy.consents.title }} />
      <ExplainerSheet
        id={explainer ? 'feed' : null}
        onClose={() => setExplainer(false)}
        testID="consent-feed-explainer-sheet"
      />
      {!consents.data ? (
        consents.isError ? (
          <ErrorState
            variant={isOfflineError(consents.error) ? 'offline' : 'error'}
            message={isOfflineError(consents.error) ? undefined : copy.consents.error}
            onRetry={() => void consents.refetch()}
            retrying={consents.isRefetching}
            testID="consents-error"
          />
        ) : (
          <View className="gap-3 px-5 py-4" testID="consents-loading">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </View>
        )
      ) : (
        <View className="gap-4 px-5 py-4">
          <Text className="text-sm text-text-muted">{copy.consents.intro}</Text>
          {consents.data.data.map((c) => {
            const pending = update.isPending && update.variables?.key === c.key;
            return (
              <Card key={c.key} className="gap-2" testID={`consent-${c.key}`}>
                <View className="flex-row items-center gap-3">
                  <Text className="flex-1 text-base font-display text-text">{c.title}</Text>
                  <Switch
                    value={pending ? update.variables!.granted : c.granted}
                    disabled={update.isPending}
                    onValueChange={(granted) => update.mutate({ key: c.key, granted })}
                    trackColor={{ true: colors.primary, false: colors.borderStrong }}
                    thumbColor={colors.surface}
                    accessibilityLabel={c.title}
                    testID={`consent-${c.key}-switch`}
                  />
                </View>
                <Text className="text-sm text-text-muted">{c.description}</Text>
                {c.key === 'personalisation' && feedOn ? (
                  <Button
                    label={copy.consents.howFeedWorks}
                    variant="ghost"
                    size="sm"
                    className="self-start"
                    onPress={() => setExplainer(true)}
                    testID="consent-feed-explainer"
                  />
                ) : null}
                {c.updatedAt ? (
                  <Text className="text-xs text-text-subtle" testID={`consent-${c.key}-updated`}>
                    {copy.consents.updated(formatLegalDate(c.updatedAt))}
                  </Text>
                ) : null}
              </Card>
            );
          })}
          {update.isError ? (
            <InlineNotice
              tone="error"
              message={
                isOfflineError(update.error)
                  ? copy.export.offline
                  : errorMessage(update.error, copy.consents.saveFailed)
              }
              testID="consents-save-error"
            />
          ) : null}
          <Button
            label={copy.consents.policy}
            variant="ghost"
            className="self-start"
            onPress={() => router.push({ pathname: '/legal/[id]', params: { id: 'privacy' } })}
            testID="consents-policy"
          />
        </View>
      )}
    </Screen>
  );
}
