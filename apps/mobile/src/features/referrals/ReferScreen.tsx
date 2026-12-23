import Ionicons from '@expo/vector-icons/Ionicons';
import type { Money, ReferredPerson } from '@nexa/api-contract';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  ErrorState,
  ListItem,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { Amount } from '@/features/earnings/Amount';
import { usePayAccess } from '@/features/earnings/use-earnings';
import { shortDate } from '@/features/earnings/earnings-ui';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { isSeller } from '@/features/profile/is-seller';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { useTheme } from '@/theme/ThemeProvider';

import { AttachCard } from './AttachCard';
import { CodeSheet } from './CodeSheet';
import { copy, referredChip } from './copy';
import { useIsAmbassador, useReferralProgramme, useReferredPeople } from './use-referrals';

const PREVIEW = 5;

/** /account/refer — "Refer and earn" (R8, flag `referrals`). */
export function ReferScreen() {
  const { colors } = useTheme();
  const seller = isSeller(useAuthStore((s) => s.user));
  const payAccess = usePayAccess();
  const programme = useReferralProgramme();
  const people = useReferredPeople(PREVIEW);
  const leaderboard = useFeatureFlag('affiliateLeaderboard');
  const ambassador = useIsAmbassador();
  const [codeSheet, setCodeSheet] = useState(false);
  const p = programme.data;
  const preview = people.data?.pages[0]?.data ?? [];
  const more = !!people.data?.pages[0]?.nextCursor;

  // Terms first (F13 legal): sharing opens only once the server says they're accepted.
  const share = () =>
    router.push(p?.terms.accepted ? '/account/refer/share' : '/account/refer/terms');

  return (
    <Screen
      padded={false}
      scroll
      testID="refer-screen"
      footer={
        p ? (
          <Button
            label={copy.refer.share}
            onPress={share}
            fullWidth
            icon={<Ionicons name="share-social-outline" size={18} color={colors.textInverse} />}
            accessibilityHint={p.terms.accepted ? copy.kit.title : copy.refer.terms.body}
            testID="refer-share"
          />
        ) : undefined
      }>
      <Stack.Screen options={{ title: copy.refer.title }} />
      {!p ? (
        programme.isError ? (
          <ErrorState
            variant={isOfflineError(programme.error) ? 'offline' : 'error'}
            message={
              isOfflineError(programme.error)
                ? undefined
                : errorMessage(programme.error, copy.refer.error)
            }
            onRetry={() => void programme.refetch()}
            retrying={programme.isRefetching}
            testID="refer-error"
          />
        ) : (
          <View className="gap-4 px-5 pt-4" testID="refer-loading">
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </View>
        )
      ) : (
        <View className="gap-4 px-5 pb-6 pt-4">
          <Text variant="bodyLg" testID="refer-headline">
            {p.headline}
          </Text>

          <Card className="gap-4" testID="refer-totals">
            <View className="flex-row">
              <Total
                label={copy.refer.totals.earned}
                value={p.totals.earned}
                testID="refer-earned"
              />
              <Total
                label={copy.refer.totals.pending}
                value={p.totals.pending}
                testID="refer-pending"
              />
            </View>
            <View className="flex-row">
              <Total
                label={copy.refer.totals.available}
                value={p.totals.available}
                testID="refer-available"
              />
              <Total label={copy.refer.totals.paid} value={p.totals.paid} testID="refer-paid" />
            </View>
            <Text className="text-caption text-text-muted">{copy.earnings.inF7}</Text>
          </Card>

          {p.payNote ? (
            <Card className="gap-2 border-warning bg-warning-bg" testID="refer-pay-note">
              <View className="flex-row">
                <Badge label={copy.refer.payHold} variant="warning" />
              </View>
              <Text className="text-body-sm text-text">{p.payNote}</Text>
              {p.payNoteAction === 'verify' ? (
                <Button
                  label={copy.refer.verify}
                  variant="ghost"
                  size="sm"
                  onPress={() => router.push('/seller/verification')}
                  testID="refer-pay-note-verify"
                />
              ) : null}
            </Card>
          ) : null}
          {p.reviewNote ? (
            <Card className="gap-2 bg-surface-muted" testID="refer-review-note">
              <View className="flex-row">
                <Badge label={copy.refer.inReview} variant="info" />
              </View>
              <Text className="text-body-sm text-text">{p.reviewNote}</Text>
            </Card>
          ) : null}

          {!p.terms.accepted ? (
            <Card className="gap-2" testID="refer-terms-card">
              <Text variant="subheading">{copy.refer.terms.title}</Text>
              <Text className="text-body-sm text-text-muted">{copy.refer.terms.body}</Text>
              <Button
                label={copy.refer.terms.read}
                variant="secondary"
                size="sm"
                onPress={() => router.push('/account/refer/terms')}
                testID="refer-terms-open"
              />
            </Card>
          ) : null}

          <Card className="gap-3" testID="refer-code-card">
            <Text variant="overline" className="text-text-muted">
              {copy.refer.yourCode}
            </Text>
            <Text
              className="font-display text-title text-text"
              accessibilityLabel={`${copy.refer.yourCode} ${p.code.split('').join(' ')}`}
              testID="refer-code">
              {p.code}
            </Text>
            <Text className="text-body-sm text-text-muted" numberOfLines={1} testID="refer-link">
              {p.link.replace(/^https?:\/\//, '')}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {p.terms.accepted ? (
                <CopyButton value={p.link} label={copy.refer.copyLink} testID="refer-copy-link" />
              ) : null}
              <Button
                label={copy.refer.changeCode}
                variant="ghost"
                size="sm"
                onPress={() =>
                  p.terms.accepted ? setCodeSheet(true) : router.push('/account/refer/terms')
                }
                testID="refer-change-code"
              />
            </View>
          </Card>

          {p.referredBy ? (
            <Text className="text-body-sm text-text-muted" testID="refer-referred-by">
              {copy.refer.referredBy(p.referredBy.displayName)}
            </Text>
          ) : null}

          <View className="gap-2">
            <View className="flex-row items-center justify-between">
              <Text variant="heading" accessibilityRole="header">
                {copy.refer.people}
              </Text>
              {more ? (
                <Button
                  label={copy.refer.seeAll}
                  variant="ghost"
                  size="sm"
                  onPress={() => router.push('/account/refer/people')}
                  testID="refer-people-all"
                />
              ) : null}
            </View>
            {people.isPending ? (
              <Skeleton className="h-14 w-full" />
            ) : people.isError ? (
              <ErrorState
                variant={isOfflineError(people.error) ? 'offline' : 'error'}
                onRetry={() => void people.refetch()}
                testID="refer-people-error"
              />
            ) : !preview.length ? (
              <EmptyState
                icon="people-outline"
                title={copy.refer.emptyTitle}
                description={copy.refer.emptyBody}
                testID="refer-people-empty"
              />
            ) : (
              <Card flush className="px-5" testID="refer-people">
                {preview.map((person, i) => (
                  <PersonRow key={person.id} person={person} last={i === preview.length - 1} />
                ))}
              </Card>
            )}
          </View>

          <Card flush className="px-5">
            <ListItem
              icon="cash-outline"
              title={copy.refer.earnings}
              subtitle={copy.refer.earningsBody}
              onPress={() => router.push('/account/refer/earnings')}
              testID="refer-earnings"
              last={!leaderboard && !ambassador && (seller || payAccess !== 'yes')}
            />
            {!seller && payAccess === 'yes' ? (
              // Sellers reach payouts from their store; a buyer who refers needs a way in here.
              <ListItem
                icon="card-outline"
                title={copy.refer.getPaid}
                subtitle={copy.refer.getPaidBody}
                onPress={() => router.push('/seller/earnings')}
                testID="refer-get-paid"
                last={!leaderboard && !ambassador}
              />
            ) : null}
            {ambassador ? (
              <ListItem
                icon="school-outline"
                title={copy.ambassador.title}
                subtitle={copy.ambassador.profileRowBody}
                onPress={() => router.push('/account/ambassador')}
                testID="refer-ambassador"
                last={!leaderboard}
              />
            ) : null}
            {leaderboard ? (
              <ListItem
                icon="trophy-outline"
                title={copy.board.title}
                subtitle={copy.board.rowBody}
                onPress={() => router.push('/leaderboards?tab=referrers')}
                testID="refer-leaderboard"
                last
              />
            ) : null}
          </Card>

          {p.attach.open && p.attach.closesAt ? <AttachCard closesAt={p.attach.closesAt} /> : null}

          <CodeSheet visible={codeSheet} onClose={() => setCodeSheet(false)} programme={p} />
        </View>
      )}
    </Screen>
  );
}

function Total({ label, value, testID }: { label: string; value: Money; testID: string }) {
  return (
    <View className="flex-1 gap-1">
      <Text variant="overline" className="text-text-muted">
        {label}
      </Text>
      <Amount value={value} size="lg" testID={testID} />
    </View>
  );
}

export function PersonRow({ person, last }: { person: ReferredPerson; last?: boolean }) {
  return (
    <ListItem
      title={person.storeName ?? person.displayName}
      subtitle={
        person.salesCount > 0
          ? copy.people.sales(person.salesCount)
          : copy.people.joined(shortDate(person.joinedAt))
      }
      right={
        <Badge
          label={person.statusLabel}
          variant={referredChip[person.status]}
          testID={`referred-${person.id}-chip`}
        />
      }
      onPress={() => router.push(`/account/refer/people/${person.id}`)}
      testID={`referred-${person.id}`}
      last={last}
    />
  );
}
