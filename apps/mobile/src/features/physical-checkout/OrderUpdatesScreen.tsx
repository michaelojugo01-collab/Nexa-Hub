import { Stack } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Button, ErrorState, Input, Screen, Skeleton, Text, Toggle } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';

import { checkoutCopy as words } from './copy';
import { useOrderUpdates, useSetOrderUpdates } from './use-physical-returns';

/**
 * Profile → Notifications → Order updates (R5 Part B, `whatsappOrderMessages`). WhatsApp is
 * off by default (R5-7); the number is the buyer's own (prefilled by the server). Nexa sends
 * the templates; the app never sends WhatsApp messages.
 */
export function OrderUpdatesScreen() {
  const online = useOnline();
  const setting = useOrderUpdates();

  const title = <Stack.Screen options={{ title: words.orderUpdatesTitle }} />;
  if (!setting.data) {
    return (
      <Screen padded={false} edges={['bottom']} testID="order-updates">
        {title}
        {setting.isPending ? (
          <View className="gap-3 px-5 py-4" testID="order-updates-loading">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-14 w-full" />
          </View>
        ) : (
          <ErrorState
            error={setting.error}
            variant={online ? undefined : 'offline'}
            message={isOfflineError(setting.error) ? undefined : errorMessage(setting.error)}
            onRetry={() => void setting.refetch()}
            testID="order-updates-error"
          />
        )}
      </Screen>
    );
  }

  return <OrderUpdatesForm initial={setting.data} title={title} />;
}

function OrderUpdatesForm({
  initial,
  title,
}: {
  initial: { whatsapp: boolean; phone?: string | null };
  title: ReactNode;
}) {
  const save = useSetOrderUpdates();
  const [on, setOn] = useState(initial.whatsapp);
  const [phone, setPhone] = useState(initial.phone ?? '');
  const [error, setError] = useState<string | undefined>();
  return (
    <Screen
      edges={['bottom']}
      testID="order-updates"
      footer={
        <Button
          label={words.orderUpdatesSave}
          fullWidth
          loading={save.isPending}
          onPress={() => {
            setError(undefined);
            save.mutate(
              { whatsapp: on, phone: phone.trim() || null },
              {
                onSuccess: () => {
                  haptics.success();
                  toast.show(words.orderUpdatesSaved, 'success');
                },
                onError: (e) => {
                  haptics.error();
                  setError(errorMessage(e));
                },
              },
            );
          }}
          testID="order-updates-save"
        />
      }>
      {title}
      <View className="gap-5 pt-4">
        <View className="flex-row items-center gap-3">
          <View className="flex-1 gap-0.5">
            <Text className="text-body text-text">{words.orderUpdatesWhatsapp}</Text>
            <Text className="text-body-sm text-text-muted">{words.orderUpdatesHelp}</Text>
          </View>
          <Toggle
            value={on}
            onValueChange={setOn}
            accessibilityLabel={words.orderUpdatesWhatsapp}
            testID="order-updates-toggle"
          />
        </View>
        {on ? (
          <Input
            label={words.orderUpdatesPhone}
            kind="phone"
            value={phone}
            onChangeText={setPhone}
            error={error}
            testID="order-updates-phone"
          />
        ) : null}
      </View>
    </Screen>
  );
}
