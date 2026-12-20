import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, Input, Screen, Sheet, Text } from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { useBroadcastAudience, useSendBroadcast } from './use-broadcast';
import { useMyTiers } from './use-tiers';

const BODY_MAX = 2000;

/**
 * Write a broadcast (R3). The audience is all members with access, or a tier and above; the
 * server says how many that is and the confirm repeats its words. Sending carries the count
 * the creator saw: if it changed meanwhile the server refuses (RECIPIENTS_CHANGED) and the
 * new count is shown before sending again. One Idempotency-Key per message, so a double tap
 * or a retry never sends twice. Fans can't reply (spec).
 */
export function BroadcastComposerScreen() {
  const tiers = useMyTiers();
  const live = tiers.data?.data.filter((t) => t.state === 'live') ?? [];
  const [minTierId, setMinTierId] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [changed, setChanged] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [key, setKey] = useState(() => newIdempotencyKey('bc'));
  const audience = useBroadcastAudience(minTierId);
  const send = useSendBroadcast();

  function review() {
    if (!body.trim()) {
      setFormError(copy.broadcast.needMessage);
      return;
    }
    setFormError(null);
    setChanged(false);
    void audience.refetch();
    setConfirming(true);
  }

  function sendNow() {
    const expected = audience.data?.recipients;
    if (send.isPending || expected === undefined) return;
    send.mutate(
      {
        key,
        body: {
          audience: { minTierId },
          body: body.trim(),
          link: link.trim() || null,
          expectedRecipients: expected,
        },
      },
      {
        onSuccess: () => {
          setConfirming(false);
          setKey(newIdempotencyKey('bc'));
          toast.show(copy.broadcast.sent, 'success');
          router.back();
        },
        onError: (e) => {
          if (errorCode(e) === 'RECIPIENTS_CHANGED') {
            // Nothing was sent: show the server's new count and ask again.
            setChanged(true);
            setKey(newIdempotencyKey('bc'));
            void audience.refetch();
            return;
          }
          setConfirming(false);
          if (isOfflineError(e)) toast.show(copy.broadcast.offline, 'error');
          else setFormError(errorMessage(e));
        },
      },
    );
  }

  return (
    <Screen
      padded={false}
      scroll
      edges={['top', 'bottom']}
      testID="broadcast-composer"
      footer={
        <Button label={copy.broadcast.send} onPress={review} fullWidth testID="broadcast-send" />
      }>
      <ItemHeader title={copy.broadcast.newTitle} testID="broadcast-composer-header" />
      <View className="gap-5 px-5 py-4">
        <View className="gap-2">
          <Text className="font-display text-label text-text">{copy.broadcast.audience}</Text>
          <View className="flex-row flex-wrap gap-2" testID="broadcast-audience">
            <Chip
              label={copy.broadcast.all}
              selected={minTierId === null}
              onPress={() => setMinTierId(null)}
              testID="broadcast-audience-all"
            />
            {live.map((t) => (
              <Chip
                key={t.id}
                label={copy.broadcast.tierAndAbove(t.name)}
                selected={minTierId === t.id}
                onPress={() => setMinTierId(t.id)}
                testID={`broadcast-audience-${t.id}`}
              />
            ))}
          </View>
          <Text className="text-body-sm text-text-muted" testID="broadcast-audience-label">
            {audience.data?.label ?? ' '}
          </Text>
        </View>
        <Input
          label={copy.broadcast.message}
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={BODY_MAX}
          error={formError ?? undefined}
          testID="broadcast-body"
        />
        <Input
          label={copy.broadcast.link}
          value={link}
          onChangeText={setLink}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          helper={copy.broadcast.linkHelp}
          testID="broadcast-link"
        />
        <Text className="text-caption text-text-muted">{copy.broadcast.readOnlyNote}</Text>
      </View>

      <Sheet
        visible={confirming}
        onClose={() => setConfirming(false)}
        title={copy.broadcast.confirmTitle}
        testID="broadcast-confirm">
        <View className="gap-4 pb-2">
          {changed ? (
            <Text className="text-body text-text" testID="broadcast-confirm-changed">
              {copy.broadcast.countChanged}
            </Text>
          ) : null}
          <Text className="font-display text-subheading text-text" testID="broadcast-confirm-to">
            {audience.data ? copy.broadcast.confirmTo(audience.data.label) : ' '}
          </Text>
          <Text className="text-body-sm text-text-muted">{copy.broadcast.confirmBody}</Text>
          <Button
            label={copy.broadcast.confirm}
            onPress={sendNow}
            loading={send.isPending}
            disabled={!audience.data || audience.isFetching}
            testID="broadcast-confirm-send"
          />
          <Button
            label={copy.broadcast.cancel}
            variant="ghost"
            onPress={() => setConfirming(false)}
            testID="broadcast-confirm-cancel"
          />
        </View>
      </Sheet>
    </Screen>
  );
}
