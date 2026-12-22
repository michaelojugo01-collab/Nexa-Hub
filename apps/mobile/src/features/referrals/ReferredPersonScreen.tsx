import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Badge, Card, ErrorState, Screen, Skeleton, Text } from '@/components';
import { longDate } from '@/features/earnings/earnings-ui';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

import { copy, referredChip } from './copy';
import { EarningRow } from './EarningRow';
import { useReferralEarnings, useReferredPerson } from './use-referrals';

/** /account/refer/people/[id] — the server's steps for one referral and what it earned. */
export function ReferredPersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const detail = useReferredPerson(id);
  const earnings = useReferralEarnings(id);
  const d = detail.data;
  const rows = earnings.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Screen scroll testID="referred-person">
      <Stack.Screen options={{ title: copy.people.detail }} />
      {!d ? (
        detail.isError ? (
          <ErrorState
            variant={isOfflineError(detail.error) ? 'offline' : 'error'}
            message={
              isOfflineError(detail.error)
                ? undefined
                : errorMessage(detail.error, copy.people.error)
            }
            onRetry={() => void detail.refetch()}
            testID="referred-person-error"
          />
        ) : (
          <View className="gap-3 py-4" testID="referred-person-loading">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-32 w-full" />
          </View>
        )
      ) : (
        <View className="gap-4 py-4">
          <View className="gap-2">
            <Text variant="heading" accessibilityRole="header" testID="referred-person-name">
              {d.person.storeName ?? d.person.displayName}
            </Text>
            <View className="flex-row">
              <Badge
                label={d.person.statusLabel}
                variant={referredChip[d.person.status]}
                testID="referred-person-chip"
              />
            </View>
          </View>
          {d.note ? (
            <Card className="bg-surface-muted" testID="referred-person-note">
              <Text className="text-body-sm text-text">{d.note}</Text>
            </Card>
          ) : null}

          <Card className="gap-3" testID="referred-person-steps">
            <Text variant="overline" className="text-text-muted">
              {copy.people.progress}
            </Text>
            {d.steps.map((s) => (
              <View
                key={s.key}
                className="flex-row items-start gap-3"
                accessible
                accessibilityLabel={`${s.label}, ${s.done ? 'done' : 'not yet'}`}
                testID={`referred-step-${s.key}`}>
                <Ionicons
                  name={s.done ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={s.done ? colors.success : colors.textMuted}
                />
                <View className="flex-1">
                  <Text className={s.done ? 'text-body text-text' : 'text-body text-text-muted'}>
                    {s.label}
                  </Text>
                  {s.at ? (
                    <Text className="text-caption text-text-muted">{longDate(s.at)}</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </Card>

          <View className="gap-1">
            <Text variant="subheading">{copy.people.commission}</Text>
            {earnings.isPending ? (
              <Skeleton className="h-14 w-full" />
            ) : !rows.length ? (
              <Text className="text-body-sm text-text-muted" testID="referred-person-no-earnings">
                {copy.people.noEarnings}
              </Text>
            ) : (
              rows.map((r) => <EarningRow key={r.id} item={r} showName={false} />)
            )}
          </View>
        </View>
      )}
    </Screen>
  );
}
