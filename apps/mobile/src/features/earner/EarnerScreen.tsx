import type { LevelEvent, MyEarner } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  LevelChevrons,
  LevelEmblem,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { Amount } from '@/features/earnings/Amount';
import { longDate } from '@/features/earnings/earnings-ui';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { ExplainerSheet } from '@/features/guidance/ExplainerSheet';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { EarnerProgress } from './EarnerProgress';
import { useEarner, useEarnerHistory, useEarnerOn } from './use-earner';

const EMBLEM = 96;

function Steps({ earner }: { earner: MyEarner }) {
  const { colors } = useTheme();
  return (
    <Card flush className="px-5" testID="earner-steps">
      {earner.steps.map((s, i) => (
        <View
          key={s.level.key}
          accessible
          accessibilityLabel={`${s.level.name}, ${s.thresholdLabel}${s.reached ? `, ${copy.reached}` : ''}`}
          testID={`earner-step-${s.level.key}`}
          className={cn(
            'flex-row items-center gap-3 py-3',
            i < earner.steps.length - 1 && 'border-b border-border',
          )}>
          <LevelChevrons
            rank={s.level.rank}
            size={24}
            color={s.reached ? colors.text : colors.textMuted}
          />
          <View className="flex-1">
            <Text variant="label" className={s.reached ? 'text-text' : 'text-text-muted'}>
              {s.level.name}
            </Text>
            <Text className="text-body-sm text-text-muted">{s.thresholdLabel}</Text>
          </View>
          {s.reached ? <Badge label={copy.reached} icon="checkmark" /> : null}
        </View>
      ))}
    </Card>
  );
}

function EventRow({ event, last }: { event: LevelEvent; last: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      className={cn('flex-row items-center gap-3 py-3', !last && 'border-b border-border')}
      testID={`earner-event-${event.kind}-${event.level?.key ?? 'none'}`}>
      <View className="w-6 items-center">
        {event.kind === 'reset' || !event.level ? (
          <Ionicons name="shield-outline" size={20} color={colors.textMuted} />
        ) : (
          <LevelChevrons rank={event.level.rank} size={24} color={colors.text} />
        )}
      </View>
      <View className="flex-1">
        <Text className="text-body text-text">{event.label}</Text>
        <Text className="text-caption text-text-muted">{longDate(event.at)}</Text>
      </View>
    </View>
  );
}

function History() {
  const history = useEarnerHistory();
  const events = history.data?.pages.flatMap((p) => p.data) ?? [];
  if (history.isPending) return <Skeleton className="h-24 w-full rounded-lg" />;
  if (history.isError && !events.length) {
    return (
      <Card className="gap-3" testID="earner-history-error">
        <Text className="text-body-sm text-text-muted">{copy.historyError}</Text>
        <Button
          label="Try again"
          variant="secondary"
          size="sm"
          loading={history.isFetching}
          onPress={() => void history.refetch()}
          testID="earner-history-retry"
        />
      </Card>
    );
  }
  if (!events.length) {
    return (
      <Text className="text-body-sm text-text-muted" testID="earner-history-empty">
        {copy.historyEmpty}
      </Text>
    );
  }
  return (
    <>
      <Card flush className="px-5" testID="earner-history">
        {events.map((e, i) => (
          <EventRow key={e.id} event={e} last={i === events.length - 1} />
        ))}
      </Card>
      {history.hasNextPage ? (
        <Button
          label={copy.more}
          variant="ghost"
          loading={history.isFetchingNextPage}
          onPress={() => void history.fetchNextPage()}
          testID="earner-history-more"
        />
      ) : null}
    </>
  );
}

/** /seller/earner (R12): my level, how far the next one is, the levels and my history. */
export function EarnerScreen() {
  const on = useEarnerOn();
  const earner = useEarner();
  const [explaining, setExplaining] = useState(false);
  const { hidden, toggle, load } = useHideAmounts();
  useEffect(() => void load(), [load]);
  const e = earner.data;

  let body;
  if (!on) {
    body = <EmptyState icon="ribbon-outline" title={copy.off} testID="earner-off" />;
  } else if (e) {
    body = (
      <View className="gap-6 py-5">
        <Card className="items-center gap-4" testID="earner-hero">
          {e.level ? <LevelEmblem rank={e.level.rank} size={EMBLEM} /> : null}
          <Text
            accessibilityRole="header"
            className="font-display text-title text-text"
            testID="earner-level">
            {e.level?.name ?? copy.noLevel}
          </Text>
          <View className="items-center gap-1">
            <Text variant="overline" className="text-text-muted">
              {copy.volume}
            </Text>
            <Amount value={e.volume} size="xl" testID="earner-volume" />
            <Text className="text-center text-caption text-text-muted">{copy.volumeHelp}</Text>
          </View>
          <View className="w-full">
            <EarnerProgress earner={e} testID="earner-progress" />
          </View>
        </Card>
        <View className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text accessibilityRole="header" variant="heading" className="text-text">
              {copy.steps}
            </Text>
            <Button
              label={copy.how}
              variant="ghost"
              size="sm"
              onPress={() => setExplaining(true)}
              testID="earner-how"
            />
          </View>
          <Steps earner={e} />
        </View>
        <View className="gap-3">
          <Text accessibilityRole="header" variant="heading" className="text-text">
            {copy.history}
          </Text>
          <History />
        </View>
      </View>
    );
  } else if (earner.isError) {
    body = (
      <ErrorState
        variant={isOfflineError(earner.error) ? 'offline' : 'error'}
        message={errorMessage(earner.error)}
        onRetry={() => void earner.refetch()}
        retrying={earner.isFetching}
        testID="earner-error"
      />
    );
  } else {
    body = (
      <View className="gap-5 py-5" testID="earner-loading">
        <Skeleton className="h-64 w-full rounded-lg" />
        <Skeleton className="h-48 w-full rounded-lg" />
      </View>
    );
  }

  return (
    <Screen
      scroll
      padded={false}
      footer={
        on && e?.level ? (
          <Button
            label={copy.shareCard}
            fullWidth
            onPress={() => router.push('/seller/earner/card')}
            testID="earner-share"
          />
        ) : undefined
      }
      testID="earner-screen">
      <ItemHeader
        title={copy.title}
        testID="earner-header"
        right={
          on && e ? (
            <IconButton
              icon={hidden ? 'eye-off-outline' : 'eye-outline'}
              accessibilityLabel={hidden ? copy.show : copy.hide}
              onPress={toggle}
              className="-mr-3"
              testID="earner-hide"
            />
          ) : undefined
        }
      />
      <View className="px-5">{body}</View>
      <ExplainerSheet
        id={explaining ? 'earner_levels' : null}
        onClose={() => setExplaining(false)}
        testID="earner-explainer"
      />
    </Screen>
  );
}
