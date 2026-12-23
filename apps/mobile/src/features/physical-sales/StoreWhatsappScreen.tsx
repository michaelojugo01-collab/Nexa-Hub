import type { StoreWhatsapp } from '@nexa/api-contract';
import { isApiError } from '@nexa/api-contract';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, EmptyState, ErrorState, Input, Screen, Skeleton, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { OtpInput } from '@/features/auth/OtpInput';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { haptics } from '@/lib/haptics';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';

import { salesCopy } from './copy';
import {
  useStartStoreWhatsapp,
  useStoreWhatsapp,
  useVerifyStoreWhatsapp,
} from './use-store-whatsapp';

const words = salesCopy.whatsapp;

/**
 * /seller/whatsapp (R5 Part B, `whatsappOrderMessages`): the store's WhatsApp number for the
 * buyer's "Chat on WhatsApp" link. The server sends a code to the number and only a verified
 * number is ever shown to buyers (R5-7). The app never sends WhatsApp messages.
 */
export function StoreWhatsappScreen() {
  const on = useFeatureFlag('whatsappOrderMessages');
  const online = useOnline();
  const setting = useStoreWhatsapp();
  const title = <Stack.Screen options={{ title: words.title }} />;

  if (!on) {
    return (
      <Screen padded={false} edges={['bottom']} testID="store-whatsapp">
        {title}
        <EmptyState
          className="flex-1"
          icon="logo-whatsapp"
          title={words.unavailable}
          testID="store-whatsapp-unavailable"
        />
      </Screen>
    );
  }
  if (!setting.data) {
    return (
      <Screen padded={false} edges={['bottom']} testID="store-whatsapp">
        {title}
        {setting.isPending ? (
          <View className="gap-3 px-5 py-4" testID="store-whatsapp-loading">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-14 w-full" />
          </View>
        ) : (
          <ErrorState
            className="flex-1"
            error={setting.error}
            variant={online ? undefined : 'offline'}
            message={isOfflineError(setting.error) ? undefined : errorMessage(setting.error)}
            onRetry={() => void setting.refetch()}
            testID="store-whatsapp-error"
          />
        )}
      </Screen>
    );
  }
  return (
    <>
      {title}
      <WhatsappForm value={setting.data} />
    </>
  );
}

function WhatsappForm({ value }: { value: StoreWhatsapp }) {
  const start = useStartStoreWhatsapp();
  const verify = useVerifyStoreWhatsapp();
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();

  const fail = (e: unknown) => {
    haptics.error();
    const fields = isApiError(e)
      ? ((e.details as { fields?: Record<string, string> } | undefined)?.fields ?? {})
      : {};
    if (fields.phone) setFieldError(fields.phone);
    else setError(errorMessage(e));
  };

  const send = (number: string) => {
    setError(null);
    setFieldError(undefined);
    setCode('');
    start.mutate(number, {
      onSuccess: () => {
        setEditing(false);
        toast.show(words.codeSent, 'success');
      },
      onError: fail,
    });
  };

  // A code is waiting: the six boxes.
  if (value.challengeId && !editing) {
    const challengeId = value.challengeId;
    return (
      <Screen
        edges={['bottom']}
        testID="store-whatsapp"
        footer={
          <Button
            label={words.confirm}
            fullWidth
            disabled={code.length !== 6}
            loading={verify.isPending}
            onPress={() => {
              setError(null);
              verify.mutate(
                { challengeId, code },
                {
                  onSuccess: () => {
                    haptics.success();
                    toast.show(words.verified, 'success');
                  },
                  onError: (e) => {
                    setCode('');
                    fail(e);
                  },
                },
              );
            }}
            testID="store-whatsapp-confirm"
          />
        }>
        <View className="gap-5 pt-4" testID="store-whatsapp-verify">
          <View className="gap-1">
            <Text className="text-body text-text">{words.codeTitle}</Text>
            <Text className="text-body-sm text-text-muted">
              {words.codeBody(value.phone ?? '')}
            </Text>
          </View>
          <OtpInput value={code} onChange={setCode} error={!!error} testID="store-whatsapp-code" />
          {error ? (
            <InlineNotice tone="error" message={error} testID="store-whatsapp-problem" />
          ) : null}
          <Button
            label={words.changeNumber}
            variant="ghost"
            onPress={() => {
              setError(null);
              setEditing(true);
            }}
            testID="store-whatsapp-change"
          />
        </View>
      </Screen>
    );
  }

  // A verified number, shown to buyers.
  if (value.verified && value.phone && !editing) {
    return (
      <Screen edges={['bottom']} testID="store-whatsapp">
        <View className="gap-5 pt-4" testID="store-whatsapp-done">
          <View className="gap-2">
            <Text className="font-display text-label uppercase text-text-muted">
              {words.yourNumber}
            </Text>
            <Text className="text-body-lg text-text" testID="store-whatsapp-number">
              {value.phone}
            </Text>
            <View className="flex-row">
              <Badge
                label={words.verifiedBadge}
                variant="success"
                icon="checkmark-circle-outline"
                testID="store-whatsapp-verified"
              />
            </View>
            <Text className="text-body-sm text-text-muted">{words.shownTo}</Text>
          </View>
          {error ? (
            <InlineNotice tone="error" message={error} testID="store-whatsapp-problem" />
          ) : null}
          <Button
            label={words.changeNumber}
            variant="secondary"
            onPress={() => {
              setError(null);
              setEditing(true);
            }}
            testID="store-whatsapp-change"
          />
          <Button
            label={words.remove}
            variant="ghost"
            loading={start.isPending}
            onPress={() => {
              setError(null);
              start.mutate(null, {
                onSuccess: () => toast.show(words.removed, 'success'),
                onError: fail,
              });
            }}
            testID="store-whatsapp-remove"
          />
        </View>
      </Screen>
    );
  }

  // No number yet (or changing it).
  return (
    <Screen
      edges={['bottom']}
      testID="store-whatsapp"
      footer={
        <Button
          label={words.sendCode}
          fullWidth
          disabled={phone.trim().length < 10}
          loading={start.isPending}
          onPress={() => send(phone.trim())}
          testID="store-whatsapp-send"
        />
      }>
      <View className="gap-5 pt-4" testID="store-whatsapp-enter">
        <View className="gap-1">
          <Text className="text-body text-text">{words.intro}</Text>
          <Text className="text-body-sm text-text-muted">{words.introDetail}</Text>
        </View>
        <Input
          label={words.phone}
          kind="phone"
          value={phone}
          onChangeText={(t) => {
            setPhone(t);
            setFieldError(undefined);
          }}
          error={fieldError}
          maxLength={20}
          testID="store-whatsapp-phone"
        />
        {error ? (
          <InlineNotice tone="error" message={error} testID="store-whatsapp-problem" />
        ) : null}
      </View>
    </Screen>
  );
}
