import type { Guide } from '@nexa/api-contract';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Card, ErrorState, ListItem, Screen, Skeleton, Text } from '@/components';
import { useOnboarding, useUpdateOnboarding } from '@/features/onboarding/use-onboarding';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { guidanceCopy } from './copy';
import { GuideSheet } from './GuideSheet';
import { replayTips } from './guide';
import { TrustSheet } from './TrustSheet';
import { useExplainers } from './use-explainers';

const copy = guidanceCopy.help;

const guideIcons: Record<string, React.ComponentProps<typeof ListItem>['icon']> = {
  sell_first_product: 'storefront-outline',
  buying: 'bag-handle-outline',
  payouts: 'cash-outline',
  refunds: 'return-down-back-outline',
  verify: 'shield-checkmark-outline',
  refer_and_earn: 'people-outline',
};

/** Profile → Help and tips: the server's guides, replay tips, the setup guide, support. */
export function HelpScreen() {
  const explainers = useExplainers();
  const onboarding = useOnboarding();
  const restore = useUpdateOnboarding();
  const [guide, setGuide] = useState<Guide | null>(null);
  const [buying, setBuying] = useState(false);
  const [replaying, setReplaying] = useState(false);
  // Only when there is a setup guide and it was hidden (the server decides whether it shows).
  const guideHidden =
    !!onboarding.data?.checklist && onboarding.data.dismissed.includes('card:checklist');

  const open = (g: Guide) => (g.id === 'buying' ? setBuying(true) : setGuide(g));

  const replay = async () => {
    if (!explainers.data) return;
    setReplaying(true);
    try {
      await replayTips(explainers.data.tips);
      toast.show(copy.replayed, 'success');
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setReplaying(false);
    }
  };

  return (
    <Screen padded={false} testID="help-screen">
      <Stack.Screen options={{ title: copy.title }} />
      {explainers.isPending ? (
        <View className="gap-3 px-5 pt-4" testID="help-loading">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="aspect-4/3 w-full" />
        </View>
      ) : explainers.isError ? (
        <ErrorState
          variant={isOfflineError(explainers.error) ? 'offline' : 'error'}
          message={errorMessage(explainers.error)}
          onRetry={() => void explainers.refetch()}
          testID="help-error"
        />
      ) : (
        <ScrollView contentContainerClassName="gap-3 px-5 pb-8 pt-4">
          <Text variant="overline" className="text-text-muted" accessibilityRole="header">
            {copy.guides}
          </Text>
          <Card flush className="px-5">
            {explainers.data.guides.map((g, i, all) => (
              <ListItem
                key={g.id}
                icon={guideIcons[g.id] ?? 'book-outline'}
                title={g.title}
                subtitle={g.summary}
                onPress={() => open(g)}
                testID={`help-guide-${g.id}`}
                last={i === all.length - 1}
              />
            ))}
          </Card>

          <Text variant="overline" className="mt-3 text-text-muted" accessibilityRole="header">
            {copy.tips}
          </Text>
          <Card flush className="px-5">
            <ListItem
              icon="bulb-outline"
              title={copy.replay}
              subtitle={copy.replayBody}
              onPress={() => void replay()}
              disabled={replaying}
              testID="help-replay-tips"
              last={!guideHidden}
            />
            {guideHidden ? (
              <ListItem
                icon="list-outline"
                title={copy.setupGuide}
                subtitle={copy.setupGuideBody}
                onPress={() =>
                  restore.mutate(
                    { restore: ['card:checklist'] },
                    {
                      onSuccess: () => router.navigate('/'),
                      onError: (error) => toast.show(errorMessage(error), 'error'),
                    },
                  )
                }
                testID="help-setup-guide"
                last
              />
            ) : null}
          </Card>

          <Card flush className="mt-3 px-5">
            <ListItem
              icon="chatbubble-ellipses-outline"
              title={copy.support}
              subtitle={copy.supportBody}
              disabled
              testID="help-support"
              last
            />
          </Card>
        </ScrollView>
      )}
      <GuideSheet guide={guide} onClose={() => setGuide(null)} testID="help-guide-sheet" />
      <TrustSheet
        visible={buying}
        onContinue={() => setBuying(false)}
        onClose={() => setBuying(false)}
        actionLabel={copy.close}
        testID="help-trust-sheet"
      />
    </Screen>
  );
}
