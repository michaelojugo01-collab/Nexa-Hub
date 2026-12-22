import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack } from 'expo-router';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ListItem,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { Amount } from '@/features/earnings/Amount';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

import { copy, periodChip } from './copy';
import { PeriodCard } from './PeriodCard';
import { SignupRow } from './SignupRow';
import {
  useAmbassador,
  useAmbassadorPeriods,
  useAmbassadorSignups,
  useReferralProgramme,
} from './use-referrals';

const PREVIEW = 5;

/** /account/ambassador — a campus ambassador's month, sign-ups, past months and tools (R8). */
export function AmbassadorScreen() {
  const { colors } = useTheme();
  const me = useAmbassador();
  const programme = useReferralProgramme();
  const signups = useAmbassadorSignups(null, PREVIEW);
  const periods = useAmbassadorPeriods();
  const d = me.data;
  const preview = signups.data?.pages[0]?.data ?? [];
  const past = periods.data?.data ?? [];

  if (me.isError && errorCode(me.error) === 'NOT_AN_AMBASSADOR') {
    return (
      <Screen testID="ambassador-screen">
        <Stack.Screen options={{ title: copy.ambassador.title }} />
        <EmptyState
          icon="school-outline"
          title={copy.ambassador.notOne}
          description={copy.ambassador.notOneBody}
          testID="ambassador-not-one"
        />
      </Screen>
    );
  }

  return (
    <Screen
      padded={false}
      scroll
      testID="ambassador-screen"
      footer={
        d ? (
          <Button
            label={copy.ambassador.share}
            onPress={() => router.push('/account/ambassador/share')}
            fullWidth
            icon={<Ionicons name="share-social-outline" size={18} color={colors.textInverse} />}
            testID="ambassador-share"
          />
        ) : undefined
      }>
      <Stack.Screen options={{ title: copy.ambassador.title }} />
      {!d ? (
        me.isError ? (
          <ErrorState
            variant={isOfflineError(me.error) ? 'offline' : 'error'}
            message={
              isOfflineError(me.error) ? undefined : errorMessage(me.error, copy.ambassador.error)
            }
            onRetry={() => void me.refetch()}
            retrying={me.isRefetching}
            testID="ambassador-error"
          />
        ) : (
          <View className="gap-4 px-5 pt-4" testID="ambassador-loading">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-14 w-full" />
          </View>
        )
      ) : (
        <View className="gap-4 px-5 pb-6 pt-4">
          <Text variant="bodyLg" testID="ambassador-campus">
            {d.campus.name}
          </Text>
          <PeriodCard period={d.current} current />

          {programme.data?.payNote ? (
            <Card className="gap-2 border-warning bg-warning-bg" testID="ambassador-pay-note">
              <View className="flex-row">
                <Badge label={copy.refer.payHold} variant="warning" />
              </View>
              <Text className="text-body-sm text-text">{programme.data.payNote}</Text>
              {programme.data.payNoteAction === 'verify' ? (
                <Button
                  label={copy.refer.verify}
                  variant="ghost"
                  size="sm"
                  onPress={() => router.push('/seller/verification')}
                  testID="ambassador-pay-note-verify"
                />
              ) : null}
            </Card>
          ) : null}

          <View className="gap-2">
            <View className="flex-row items-center justify-between gap-2">
              <Text variant="heading" accessibilityRole="header" className="flex-1">
                {copy.ambassador.joined}
              </Text>
              {signups.data?.pages[0]?.nextCursor ? (
                <Button
                  label={copy.refer.seeAll}
                  variant="ghost"
                  size="sm"
                  onPress={() => router.push('/account/ambassador/signups')}
                  testID="ambassador-signups-all"
                />
              ) : null}
            </View>
            {signups.isPending ? (
              <Skeleton className="h-14 w-full" />
            ) : signups.isError ? (
              <ErrorState
                variant={isOfflineError(signups.error) ? 'offline' : 'error'}
                onRetry={() => void signups.refetch()}
                testID="ambassador-signups-error"
              />
            ) : !preview.length ? (
              <EmptyState
                icon="people-outline"
                title={copy.ambassador.joinedEmpty}
                description={copy.ambassador.joinedEmptyBody}
                testID="ambassador-signups-empty"
              />
            ) : (
              <Card flush className="px-5" testID="ambassador-signups-list">
                {preview.map((s, i) => (
                  <SignupRow key={s.id} signup={s} last={i === preview.length - 1} />
                ))}
              </Card>
            )}
          </View>

          {periods.isError ? (
            <ErrorState
              variant={isOfflineError(periods.error) ? 'offline' : 'error'}
              onRetry={() => void periods.refetch()}
              testID="ambassador-periods-error"
            />
          ) : past.length ? (
            <View className="gap-2">
              <Text variant="heading" accessibilityRole="header">
                {copy.ambassador.months}
              </Text>
              <Card flush className="px-5" testID="ambassador-periods">
                {past.map((p, i) => (
                  <ListItem
                    key={p.id}
                    title={p.label}
                    right={
                      <View className="items-end gap-1">
                        <Amount value={p.total} />
                        <Badge label={p.statusLabel} variant={periodChip[p.status]} />
                      </View>
                    }
                    onPress={() => router.push(`/account/ambassador/periods/${p.id}`)}
                    testID={`ambassador-period-${p.month}`}
                    last={i === past.length - 1}
                  />
                ))}
              </Card>
            </View>
          ) : null}

          {d.tips.length ? (
            <Card className="gap-3" testID="ambassador-tips">
              <Text variant="overline" className="text-text-muted">
                {copy.ambassador.tips}
              </Text>
              {d.tips.map((tip) => (
                <View key={tip} className="flex-row gap-3">
                  <Ionicons
                    name="bulb-outline"
                    size={20}
                    color={colors.textMuted}
                    accessible={false}
                  />
                  <Text className="flex-1 text-body-sm text-text">{tip}</Text>
                </View>
              ))}
            </Card>
          ) : null}
        </View>
      )}
    </Screen>
  );
}
