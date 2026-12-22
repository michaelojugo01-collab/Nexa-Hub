import type { ImportInvite } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Badge, Button, Card, ErrorState, Screen, Sheet, Skeleton, Text } from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { ConsentBlock, ConsentLoading, useConsent } from './ImportConsent';
import { ImportFlowHeader, ImportsGate } from './ImportFlow';
import { useImportInvite, useSendImportInvite } from './use-imports';

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

/**
 * /seller/imports/[id]/invite : the one invite email. Preview (the server's words, sender,
 * unsubscribe line, recipient count) → a second consent → send → the server's result.
 * Behind `importInvites` (off at first launch).
 */
export function ImportInviteScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const invites = useFeatureFlag('importInvites');
  return (
    <ImportsGate kind="customers" also={invites}>
      <InviteBody id={id} />
    </ImportsGate>
  );
}

function InviteBody({ id }: { id: string }) {
  const invite = useImportInvite(id);
  const send = useSendImportInvite(id);
  const [asking, setAsking] = useState(false);
  const consent = useConsent('customer_email', asking);
  // One key per Send tap; a retry after a lost answer re-uses it.
  const key = useRef(newIdempotencyKey('impi'));
  const inv = invite.data;
  const sent = inv?.status === 'sent';

  function doSend() {
    const t = consent.text.data;
    if (!inv || !t) return;
    consent.record.mutate(
      { purpose: 'customer_email', textVersion: t.version, confirmed: true, importId: id },
      {
        onSuccess: (c) =>
          send.mutate(
            {
              body: { consentId: c.id, expectedRecipients: inv.recipients },
              key: key.current,
            },
            {
              onSuccess: () => {
                key.current = newIdempotencyKey('impi');
                setAsking(false);
                consent.reset();
              },
              onError: (error) => {
                if (errorCode(error) === 'VERSION_CONFLICT') void invite.refetch();
                if (!isOfflineError(error)) key.current = newIdempotencyKey('impi');
                failed(error);
              },
            },
          ),
        onError: failed,
      },
    );
  }

  function failed(error: unknown) {
    toast.show(isOfflineError(error) ? copy.errors.offline : errorMessage(error), 'error');
  }

  let body;
  if (invite.isPending) {
    body = (
      <View className="gap-3" testID="import-invite-loading">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="aspect-4/3 w-full rounded-lg" />
      </View>
    );
  } else if (!inv) {
    body = (
      <ErrorState
        variant={isOfflineError(invite.error) ? 'offline' : 'error'}
        message={errorMessage(invite.error)}
        onRetry={() => void invite.refetch()}
        retrying={invite.isFetching}
        testID="import-invite-error"
      />
    );
  } else {
    body = (
      <View className="gap-5">
        {sent && inv.result ? <InviteResult invite={inv} /> : null}
        {sent ? null : <Text className="text-body text-text-muted">{copy.invite.intro}</Text>}
        {sent ? null : (
          <Text
            className="font-display text-label uppercase text-text"
            testID="import-invite-count">
            {inv.recipients > 0 ? copy.invite.recipients(inv.recipients) : copy.invite.nobody}
          </Text>
        )}
        <Card className="gap-3" testID="import-invite-preview">
          <View className="gap-0.5">
            <Text className="text-caption text-text-muted">{copy.invite.from}</Text>
            <Text className="text-body text-text" testID="import-invite-from">
              {inv.from}
            </Text>
          </View>
          <View className="gap-0.5 border-b border-border pb-3">
            <Text className="text-caption text-text-muted">{copy.invite.subject}</Text>
            <Text className="text-body text-text">{inv.subject}</Text>
          </View>
          {inv.paragraphs.map((p, i) => (
            <Text key={i} className="text-body text-text">
              {p}
            </Text>
          ))}
          <Text
            className="border-t border-border pt-3 text-caption text-text-muted"
            testID="import-invite-unsubscribe">
            {inv.unsubscribeLine}
          </Text>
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
        inv && !sent ? (
          <Button
            label={copy.invite.send(inv.recipients)}
            onPress={() => setAsking(true)}
            disabled={inv.recipients === 0}
            fullWidth
            testID="import-invite-send"
          />
        ) : inv ? (
          <Button
            label={copy.invite.back}
            variant="secondary"
            onPress={() => router.back()}
            fullWidth
            testID="import-invite-back"
          />
        ) : undefined
      }
      testID="import-invite">
      <ImportFlowHeader
        kind="customers"
        step={null}
        title={copy.invite.title}
        testID="import-invite"
      />
      <View className="px-5 py-4">{body}</View>
      <Sheet
        visible={asking}
        onClose={() => setAsking(false)}
        title={copy.invite.confirmTitle}
        snapPoints={[0.9]}
        testID="import-invite-confirm">
        <ScrollView className="flex-1" contentContainerClassName="gap-4 pb-4">
          {consent.text.data ? (
            <ConsentBlock
              text={consent.text.data}
              checked={consent.checked}
              onToggle={consent.toggle}
              testID="import-invite-consent"
            />
          ) : (
            <ConsentLoading text={consent.text} testID="import-invite-consent" />
          )}
          <Button
            label={copy.invite.sendNow}
            onPress={doSend}
            loading={consent.record.isPending || send.isPending}
            disabled={
              !consent.text.data || !consent.checked || consent.record.isPending || send.isPending
            }
            testID="import-invite-send-now"
          />
          <Button
            label={copy.invite.cancel}
            variant="ghost"
            onPress={() => setAsking(false)}
            testID="import-invite-cancel"
          />
        </ScrollView>
      </Sheet>
    </Screen>
  );
}

function InviteResult({ invite }: { invite: ImportInvite }) {
  const r = invite.result!;
  return (
    <Card className="gap-2" testID="import-invite-result">
      <Badge label={copy.invite.sentTitle} variant="success" testID="import-invite-sent" />
      <Text
        className="font-display text-heading uppercase text-text"
        testID="import-invite-sent-count">
        {copy.invite.sent(r.sent)}
      </Text>
      <Text className="text-body-sm text-text" testID="import-invite-bounced">
        {[copy.invite.bounced(r.bounced), copy.invite.unsubscribed(r.unsubscribed)].join(' · ')}
      </Text>
      <Text className="text-caption text-text-muted">
        {copy.invite.sentAt(formatWhen(r.sentAt))}
      </Text>
    </Card>
  );
}
