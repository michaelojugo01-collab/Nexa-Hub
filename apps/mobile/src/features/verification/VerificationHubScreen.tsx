import type { Verification } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { Badge, Button, Card, ErrorState, Screen, Skeleton, Text } from '@/components';
import type { BadgeVariant } from '@/components/Badge';
import { Amount } from '@/features/earnings/Amount';
import { ItemHeader } from '@/features/library/ItemHeader';
import { formatLegalDate } from '@/features/legal/use-legal';
import { isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';
import { InfoButton } from '@/features/guidance/InfoButton';

import { copy } from './copy';
import { useVerification } from './use-verification';

const tier1Badge: Record<Verification['tier1']['status'], BadgeVariant> = {
  not_started: 'neutral',
  verified: 'success',
  manual_review: 'warning',
  rejected: 'error',
};

const tier2Badge: Record<Verification['tier2']['status'], BadgeVariant> = {
  not_started: 'neutral',
  collecting: 'warning',
  in_review: 'warning',
  approved: 'success',
  rejected: 'error',
  unavailable: 'neutral',
};

/** /seller/verification — the tier, limit and next steps exactly as the server sends them. */
export function VerificationHubScreen() {
  const verification = useVerification();
  const [refreshing, setRefreshing] = useState(false);
  const v = verification.data;

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="verification-hub">
      <ItemHeader
        title={copy.hub.title}
        right={<InfoButton explainer="tiers" testID="verification-tiers-info" />}
        testID="verification-header"
      />
      {!v ? (
        verification.isError ? (
          <ErrorState
            variant={isOfflineError(verification.error) ? 'offline' : 'error'}
            message={isOfflineError(verification.error) ? undefined : verification.error.message}
            onRetry={() => void verification.refetch()}
            retrying={verification.isRefetching}
            testID="verification-error"
          />
        ) : (
          <View className="gap-3 px-5 py-4" testID="verification-loading">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </View>
        )
      ) : (
        <ScrollView
          contentContainerClassName="gap-4 p-4 pb-10"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                const r = await verification.refetch();
                setRefreshing(false);
                if (r.isError) toast.show(copy.hub.refreshFailed, 'error');
              }}
            />
          }>
          <Text className="text-sm text-text-muted">{copy.hub.intro}</Text>
          <TierCard v={v} />
          {v.nextTier ? (
            <Card className="gap-2" testID="verification-next">
              <Text className="text-base font-display text-text">
                {copy.hub.next(v.nextTier.tierName)}
              </Text>
              <Text className="text-sm text-text">{v.nextTier.unlocks}</Text>
              <Text className="text-xs font-display text-text-muted">{copy.hub.needs}</Text>
              {v.nextTier.requirements.map((r) => (
                <Text key={r} className="text-sm text-text">
                  • {r}
                </Text>
              ))}
            </Card>
          ) : null}

          <StepCard
            title={copy.hub.tier1Title}
            body={
              v.tier1.maskedNumber
                ? `${v.tier1.idType?.toUpperCase()} ${v.tier1.maskedNumber}`
                : copy.hub.tier1Body
            }
            status={copy.tier1Status[v.tier1.status]}
            variant={tier1Badge[v.tier1.status]}
            action={v.tier1.status === 'not_started' ? copy.hub.start : copy.hub.view}
            onPress={() => router.push('/seller/verification/tier1')}
            testID="verification-tier1"
          />
          <StepCard
            title={copy.hub.tier2Title}
            body={v.tier2.status === 'unavailable' ? copy.hub.tier2Locked : copy.hub.tier2Body}
            status={copy.tier2Status[v.tier2.status]}
            variant={tier2Badge[v.tier2.status]}
            action={
              v.tier2.status === 'unavailable'
                ? null
                : v.tier2.status === 'not_started'
                  ? copy.hub.start
                  : v.tier2.status === 'collecting'
                    ? copy.hub.continue
                    : copy.hub.view
            }
            onPress={() => router.push('/seller/verification/documents')}
            testID="verification-tier2"
          />
          {/* Liveness comes from the vendor's SDK later: a placeholder only. */}
          <Card className="gap-1" testID="verification-liveness">
            <Text className="text-base font-display text-text">{copy.hub.liveness}</Text>
            <Text className="text-sm text-text-muted">{copy.hub.livenessBody}</Text>
          </Card>

          {v.history.length ? (
            <View className="gap-2" testID="verification-history">
              <Text className="text-base font-display text-text" accessibilityRole="header">
                {copy.hub.history}
              </Text>
              {v.history.map((e, i) => (
                <View
                  key={`${e.at}-${i}`}
                  className="flex-row justify-between gap-2 border-b border-border py-2"
                  testID={`verification-history-${i}`}>
                  <Text className="flex-1 text-sm text-text">{copy.events[e.type]}</Text>
                  <Text className="text-xs text-text-muted">{formatLegalDate(e.at)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

function TierCard({ v }: { v: Verification }) {
  const limit = v.limit;
  return (
    <Card className="gap-3" testID="verification-tier">
      <View className="flex-row items-center justify-between">
        <Text className="text-xs font-display text-text-muted">{copy.hub.currentTier}</Text>
        <Badge label={v.tierName} variant="inverse" testID="verification-tier-name" />
      </View>
      <Text className="text-sm text-text" testID="verification-allows">
        {v.allows}
      </Text>
      {limit ? (
        <View className="gap-2" testID="verification-limit">
          <View className="flex-row flex-wrap items-baseline gap-1">
            <Text className="text-xs text-text-muted">{copy.hub.used}</Text>
            <Amount value={limit.used} size="sm" testID="verification-limit-used" />
            <Text className="text-xs text-text-muted">{copy.hub.of}</Text>
            <Amount value={limit.amount} size="sm" testID="verification-limit-amount" />
            <Text className="text-xs text-text-muted">{limit.periodLabel}</Text>
          </View>
          {/* The bar's fill is the server's progressPercent, as is. */}
          <View
            className="h-2 overflow-hidden rounded-full bg-surface-muted"
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: limit.progressPercent }}
            testID="verification-progress">
            <View
              className={limit.reached ? 'h-2 bg-warning' : 'h-2 bg-primary'}
              style={{ width: `${limit.progressPercent}%` }}
              testID="verification-progress-fill"
            />
          </View>
          {limit.reached ? (
            <Text className="text-xs text-warning" testID="verification-limit-reached">
              {copy.hub.limitReached}
            </Text>
          ) : null}
        </View>
      ) : v.nextTier ? null : (
        <Text className="text-xs text-text-muted" testID="verification-no-limit">
          {copy.hub.noLimit}
        </Text>
      )}
    </Card>
  );
}

function StepCard({
  title,
  body,
  status,
  variant,
  action,
  onPress,
  testID,
}: {
  title: string;
  body: string;
  status: string;
  variant: BadgeVariant;
  action: string | null;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Card className="gap-2" testID={testID}>
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-base font-display text-text">{title}</Text>
        <Badge label={status} variant={variant} testID={`${testID}-status`} />
      </View>
      <Text className="text-sm text-text-muted" testID={`${testID}-body`}>
        {body}
      </Text>
      {action ? (
        <Button
          label={action}
          size="sm"
          variant="secondary"
          className="self-start"
          onPress={onPress}
          testID={`${testID}-action`}
        />
      ) : null}
    </Card>
  );
}
