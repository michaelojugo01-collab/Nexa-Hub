import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, ErrorState, Input, Screen, Skeleton, Text, Toggle } from '@/components';
import { ExplainerSheet } from '@/features/guidance/ExplainerSheet';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useMyStore } from '@/features/stores/use-my-store';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { useMyTipSettings, useUpdateMyTipSettings } from './use-tips';

/** /seller/tips (R1): tips on or off, the thank-you note, and the server's fee line. */
export function TipSettingsScreen() {
  const settings = useMyTipSettings();
  const update = useUpdateMyTipSettings();
  const store = useMyStore();
  // null: not edited, so the field shows the server's note.
  const [edited, setNote] = useState<string | null>(null);
  const [explainer, setExplainer] = useState(false);
  const s = settings.data;
  const storeSlug = store.data?.slug;

  const note = edited ?? s?.thankYouNote ?? '';

  function save(body: { enabled?: boolean; thankYouNote?: string | null }, done?: string) {
    update.mutate(body, {
      onSuccess: () => {
        setNote(null);
        if (done) toast.show(done, 'success');
      },
      onError: (error) =>
        toast.show(
          isOfflineError(error)
            ? 'You’re offline. Try again when you’re connected.'
            : errorMessage(error),
          'error',
        ),
    });
  }

  let body;
  if (settings.isPending) {
    body = (
      <View className="gap-4" testID="tip-settings-loading">
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </View>
    );
  } else if (!s) {
    body = (
      <ErrorState
        variant={isOfflineError(settings.error) ? 'offline' : 'error'}
        message={errorMessage(settings.error)}
        onRetry={() => void settings.refetch()}
        retrying={settings.isFetching}
        testID="tip-settings-error"
      />
    );
  } else {
    const noteChanged = note.trim() !== (s.thankYouNote ?? '');
    body = (
      <View className="gap-5">
        <Text className="text-body text-text-muted">{copy.settings.intro}</Text>
        <Card className="gap-2">
          <View className="flex-row items-center justify-between gap-3">
            <Text variant="label" className="flex-1 text-text">
              {copy.settings.toggle}
            </Text>
            <Toggle
              value={s.enabled}
              disabled={update.isPending}
              onValueChange={(enabled) => save({ enabled })}
              accessibilityLabel={copy.settings.toggle}
              testID="tip-settings-enabled"
            />
          </View>
          <Text className="text-body-sm text-text-muted" testID="tip-settings-enabled-help">
            {s.enabled ? copy.settings.toggleOn : copy.settings.toggleOff}
          </Text>
        </Card>
        <Card className="gap-3">
          <Input
            label={copy.settings.note}
            placeholder={copy.settings.notePlaceholder}
            helper={`${copy.settings.noteHelp} ${note.length}/${s.thankYouNoteMaxLength}`}
            value={note}
            onChangeText={setNote}
            maxLength={s.thankYouNoteMaxLength}
            multiline
            testID="tip-settings-note"
          />
          <Button
            label={copy.settings.save}
            variant="secondary"
            onPress={() => save({ thankYouNote: note.trim() || null }, copy.settings.saved)}
            disabled={!noteChanged || update.isPending}
            loading={update.isPending}
            testID="tip-settings-save"
          />
        </Card>
        <Card className="gap-1">
          <Text variant="overline" className="text-text-muted">
            {copy.settings.fee}
          </Text>
          <Text className="text-body text-text" testID="tip-settings-fee">
            {s.feeLabel}
          </Text>
          <Button
            label={copy.settings.learn}
            variant="ghost"
            size="sm"
            onPress={() => setExplainer(true)}
            testID="tip-settings-learn"
          />
        </Card>
      </View>
    );
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        storeSlug ? (
          <Button
            label={copy.settings.preview}
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/store/[slug]',
                params: { slug: storeSlug, as: 'buyer' },
              })
            }
            fullWidth
            testID="tip-settings-preview"
          />
        ) : undefined
      }
      testID="tip-settings">
      <ItemHeader title={copy.settings.title} testID="tip-settings-header" />
      <View className="px-5 py-4">{body}</View>
      <ExplainerSheet
        id={explainer ? 'tips_and_fees' : null}
        onClose={() => setExplainer(false)}
        testID="tip-settings-explainer"
      />
    </Screen>
  );
}
