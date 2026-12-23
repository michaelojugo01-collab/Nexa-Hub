import type { LeaderboardPrivacyUpdate } from '@nexa/api-contract';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  ListItem,
  Screen,
  Skeleton,
  Text,
  Toggle,
} from '@/components';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { GuestGate } from '@/features/guest/GuestGate';
import { ExplainerSheet } from '@/features/guidance/ExplainerSheet';
import { ItemHeader } from '@/features/library/ItemHeader';
import { SellerOnly } from '@/features/profile/SellerOnly';
import { errorCode, errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { LeaderboardRow } from './LeaderboardRow';
import { useLeaderboardPrivacy, useUpdateLeaderboardPrivacy } from './use-leaderboards';

const words = copy.privacy;

/**
 * /leaderboards/privacy (R12): the seller's two choices, and the exact line other people get.
 * The preview is the server's, so it can't promise something the leaderboard doesn't do.
 */
export function LeaderboardPrivacyScreen() {
  const on = useFeatureFlag('earnerLeaderboards');
  const guest = useAuthStore((s) => s.status === 'signedOut');
  const privacy = useLeaderboardPrivacy();
  const update = useUpdateLeaderboardPrivacy();
  const [explaining, setExplaining] = useState(false);
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);
  // A link can bring somebody here before signing in.
  if (guest)
    return <GuestGate reason="sell" returnTo="/leaderboards/privacy" testID="lb-privacy-guest" />;
  // The server decides who has this choice (sellers only).
  if (errorCode(privacy.error) === 'NOT_SELLER') return <SellerOnly />;

  const p = privacy.data;
  // While saving, show the choice just made; the answer (or a failure) then decides.
  const shown = { ...p, ...(update.isPending ? update.variables : null) };
  const save = (body: LeaderboardPrivacyUpdate) =>
    update.mutate(body, { onError: (e) => toast.show(errorMessage(e), 'error') });

  let body;
  if (!on) body = <EmptyState icon="podium-outline" title={copy.off} testID="lb-privacy-off" />;
  else if (p) {
    body = (
      <View className="gap-6 py-5">
        <View className="gap-3">
          <Text accessibilityRole="header" variant="heading" className="text-text">
            {words.preview}
          </Text>
          <Card flush className="overflow-hidden" testID="lb-privacy-preview">
            {p.preview ? (
              <LeaderboardRow entry={p.preview} testID="lb-privacy-preview-row" />
            ) : (
              <Text className="px-5 py-5 text-body text-text" testID="lb-privacy-preview-hidden">
                {words.hidden}
              </Text>
            )}
          </Card>
          <Text className="text-body-sm text-text-muted" testID="lb-privacy-note">
            {p.previewNote}
          </Text>
        </View>
        <Card flush className="px-5">
          <ListItem
            title={words.hideEarnings}
            subtitle={words.hideEarningsBody}
            right={
              <Toggle
                value={shown.hideEarnings ?? true}
                disabled={update.isPending || shown.hideFromLeaderboards}
                onValueChange={(v) => save({ hideEarnings: v })}
                accessibilityLabel={words.hideEarnings}
                testID="lb-privacy-hide-earnings"
              />
            }
          />
          <ListItem
            title={words.hideMe}
            subtitle={words.hideMeBody}
            right={
              <Toggle
                value={shown.hideFromLeaderboards ?? false}
                disabled={update.isPending}
                onValueChange={(v) => save({ hideFromLeaderboards: v })}
                accessibilityLabel={words.hideMe}
                testID="lb-privacy-hide-me"
              />
            }
            last
          />
        </Card>
        <Button
          label={words.how}
          variant="ghost"
          onPress={() => setExplaining(true)}
          testID="lb-privacy-how"
        />
      </View>
    );
  } else if (privacy.isError) {
    body = (
      <ErrorState
        error={privacy.error}
        message={errorMessage(privacy.error)}
        onRetry={() => void privacy.refetch()}
        retrying={privacy.isFetching}
        testID="lb-privacy-error"
      />
    );
  } else {
    body = (
      <View className="gap-5 py-5" testID="lb-privacy-loading">
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </View>
    );
  }

  return (
    <Screen scroll padded={false} testID="lb-privacy-screen">
      <ItemHeader title={words.title} testID="lb-privacy-header" />
      <View className="px-5">{body}</View>
      <ExplainerSheet
        id={explaining ? 'leaderboard_privacy' : null}
        onClose={() => setExplaining(false)}
        testID="lb-privacy-explainer"
      />
    </Screen>
  );
}
