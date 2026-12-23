import type { EarnerCardFigure } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  SegmentedControl,
  Skeleton,
  Text,
  Toggle,
} from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { track } from '@/lib/analytics';
import { cn } from '@/lib/cn';
import { logger } from '@/lib/logger';
import type { SvgRef } from '@/lib/share';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { saveCard, shareCard } from './card-image';
import { copy } from './copy';
import { EarnerCardArt, type CardShape } from './EarnerCardArt';
import { useEarnerCard, useEarnerOn } from './use-earner';

const SHAPES = [
  { value: 'story', label: copy.card.story },
  { value: 'square', label: copy.card.square },
] as const;
/** Preview widths: the whole story card fits a small phone. */
const PREVIEW = { story: spacing[40] * 1.25, square: spacing[40] * 1.75 };

/**
 * /seller/earner/card (R12): the Earner card, story or square, with the figures the seller
 * turns on. Everything starts off, every time. Drawn and saved on the phone.
 */
export function EarnerCardScreen() {
  const { colors } = useTheme();
  const on = useEarnerOn();
  const [shape, setShape] = useState<CardShape>('story');
  const [show, setShow] = useState<EarnerCardFigure['key'][]>([]);
  const [busy, setBusy] = useState<'share' | 'save' | null>(null);
  const card = useEarnerCard(show);
  const svg = useRef<SvgRef | null>(null);
  const c = card.data;
  // While a switch is being answered the picture still has the old figures: don't share it.
  const settled = !!c && !card.isPlaceholderData;

  async function run(how: 'share' | 'save') {
    if (!svg.current || !settled) return;
    setBusy(how);
    try {
      const result = await (how === 'share' ? shareCard : saveCard)(svg.current, shape);
      if (result === 'no_access') toast.show(copy.card.noAccess, 'error');
      else if (result === 'unavailable') toast.show(copy.card.noSharing, 'error');
      else {
        track('earner_card_shared', { shape, how, figures: show });
        if (how === 'save') toast.show(copy.card.saved, 'success');
      }
    } catch (error) {
      logger.warn('Earner card picture failed', error);
      toast.show(copy.card.failed, 'error');
    } finally {
      setBusy(null);
    }
  }

  let body;
  if (!on) {
    body = <EmptyState icon="ribbon-outline" title={copy.off} testID="earner-card-off" />;
  } else if (c) {
    body = (
      <View className="gap-5 py-5">
        <SegmentedControl
          options={SHAPES}
          value={shape}
          onChange={setShape}
          accessibilityLabel={copy.card.shape}
          testID="earner-card-shape"
        />
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={copy.card.preview(c.level.name)}
          className="self-center overflow-hidden rounded-lg border border-border"
          testID="earner-card-preview">
          <EarnerCardArt ref={svg} card={c} shape={shape} width={PREVIEW[shape]} />
        </View>
        <View className="gap-2">
          <Text accessibilityRole="header" variant="heading" className="text-text">
            {copy.card.figures}
          </Text>
          <Text className="text-body-sm text-text-muted">{copy.card.figuresHelp}</Text>
        </View>
        <Card flush className="px-5">
          {c.figures.map((f, i) => (
            <View
              key={f.key}
              className={cn(
                'min-h-12 flex-row items-center justify-between gap-3 py-2',
                i < c.figures.length - 1 && 'border-b border-border',
              )}>
              <Text className="flex-1 text-body text-text">{f.label}</Text>
              <Toggle
                value={show.includes(f.key)}
                onValueChange={(v) =>
                  setShow((s) => (v ? [...s, f.key] : s.filter((k) => k !== f.key)))
                }
                accessibilityLabel={f.label}
                testID={`earner-card-${f.key}`}
              />
            </View>
          ))}
        </Card>
      </View>
    );
  } else if (card.isError) {
    body =
      errorCode(card.error) === 'NOT_ELIGIBLE' ? (
        <EmptyState
          icon="ribbon-outline"
          title={copy.card.notYet}
          description={copy.card.notYetBody}
          testID="earner-card-not-yet"
        />
      ) : (
        <ErrorState
          variant={isOfflineError(card.error) ? 'offline' : 'error'}
          message={errorMessage(card.error)}
          onRetry={() => void card.refetch()}
          retrying={card.isFetching}
          testID="earner-card-error"
        />
      );
  } else {
    body = (
      <View className="items-center gap-5 py-5" testID="earner-card-loading">
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="aspect-9/16 w-1/2 rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
      </View>
    );
  }

  return (
    <Screen
      scroll
      padded={false}
      footer={
        on && c ? (
          <>
            <Button
              label={copy.card.share}
              fullWidth
              icon={<Ionicons name="share-outline" size={18} color={colors.textInverse} />}
              loading={busy === 'share'}
              disabled={!settled || !!busy}
              accessibilityHint={copy.card.shareHint}
              onPress={() => void run('share')}
              testID="earner-card-share"
            />
            <Button
              label={copy.card.save}
              variant="ghost"
              fullWidth
              loading={busy === 'save'}
              disabled={!settled || !!busy}
              onPress={() => void run('save')}
              testID="earner-card-save"
            />
          </>
        ) : undefined
      }
      testID="earner-card-screen">
      <ItemHeader title={copy.card.title} testID="earner-card-header" />
      <View className="px-5">{body}</View>
    </Screen>
  );
}
