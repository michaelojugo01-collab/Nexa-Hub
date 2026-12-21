import Ionicons from '@expo/vector-icons/Ionicons';
import type { Order } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Badge, Button, Card, Screen, Sheet, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { copy as chatCopy } from '@/features/chat/copy';
import { StartChatButton } from '@/features/chat/StartChatButton';
import { dateTime } from '@/features/checkout/order-ui';
import { Timeline } from '@/features/disputes/Timeline';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { checkoutCopy as words } from './copy';
import { PhysicalSummary } from './PhysicalSummary';
import { STAGE } from './stage';
import { useConfirmReceived } from './use-physical-checkout';

/**
 * A physical order for the buyer (R5): the server's stage and sentence, the rider (their
 * phone, R5-10) or the pickup code, delivery updates, the money summary with Buyer
 * Protection, the timeline, and "I've received it" when the server allows it.
 */
export function PhysicalOrderView({ order }: { order: Order }) {
  const info = order.physical!;
  const { colors } = useTheme();
  const stage = STAGE[info.stage];
  const confirm = useConfirmReceived(order.id);
  const [asking, setAsking] = useState(false);
  // The sheet covers toasts, so a refusal is shown inside it.
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const f = info.fulfilment;
  const storeSlug = order.item?.store.slug ?? '';

  const main = info.can.confirmReceived ? (
    <Button
      label={words.received}
      fullWidth
      onPress={() => {
        setConfirmError(null);
        setAsking(true);
      }}
      testID="physical-order-received"
    />
  ) : info.can.pay ? (
    <Button
      label={words.pay}
      fullWidth
      onPress={() => router.push({ pathname: '/checkout/physical/[id]', params: { id: order.id } })}
      testID="physical-order-pay"
    />
  ) : undefined;

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll footer={main} testID="physical-order">
      <ItemHeader title={words.trackerTitle} testID="physical-order-header" />
      <View className="gap-5 px-5 pb-6">
        <Card className="gap-3" testID="physical-order-status">
          <View className="flex-row">
            <Badge
              label={stage.label}
              variant={stage.variant}
              icon={stage.icon}
              testID="physical-order-stage"
            />
          </View>
          <Text className="text-body-lg text-text" testID="physical-order-line">
            {info.statusLine}
          </Text>
          <Text className="text-caption text-text-muted">{order.item?.store.name}</Text>
          {f.autoConfirmAt && info.can.confirmReceived ? (
            <Text className="text-caption text-text-muted" testID="physical-order-auto">
              {words.autoConfirm(dateTime(f.autoConfirmAt))}
            </Text>
          ) : null}
        </Card>

        {f.pickupCode ? (
          <Card className="items-center gap-2" testID="physical-order-code">
            <Text className="font-display text-label uppercase text-text-muted">
              {words.pickupCode}
            </Text>
            <Text
              className="font-display text-title tracking-widest text-text"
              accessibilityLabel={`${words.pickupCode}: ${f.pickupCode.split('').join(' ')}`}
              testID="physical-order-code-value">
              {f.pickupCode}
            </Text>
            <Text className="text-center text-body-sm text-text-muted">{words.pickupCodeHelp}</Text>
          </Card>
        ) : null}

        {f.rider ? (
          <Card className="flex-row items-center gap-3" testID="physical-order-rider">
            <Ionicons name="bicycle-outline" size={22} color={colors.text} accessible={false} />
            <View className="flex-1">
              <Text className="font-display text-label uppercase text-text-muted">
                {words.rider}
              </Text>
              <Text className="text-body text-text">{f.rider.name}</Text>
            </View>
            <Button
              label={words.callRider(f.rider.name)}
              variant="secondary"
              size="sm"
              onPress={() => void Linking.openURL(`tel:${f.rider!.phone}`)}
              testID="physical-order-call"
            />
          </Card>
        ) : null}

        {f.events.length > 0 ? (
          <View className="gap-2" testID="physical-order-updates">
            <Text accessibilityRole="header" className="font-display text-subheading text-text">
              {words.updates}
            </Text>
            {[...f.events].reverse().map((e) => (
              <View key={e.id} className="flex-row gap-3">
                <Ionicons name="ellipse" size={8} color={colors.textMuted} accessible={false} />
                <View className="flex-1">
                  <Text className="text-body-sm text-text">
                    {e.label}
                    {e.note ? ` · ${e.note}` : ''}
                  </Text>
                  <Text className="text-caption text-text-muted">{dateTime(e.at)}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <PhysicalSummary info={info} testID="physical-order-summary" />

        {order.status !== 'pending' ? (
          <StartChatButton
            to={{ storeSlug }}
            context={{ orderId: order.id }}
            label={chatCopy.start.messageSeller}
            variant="secondary"
            testID="physical-order-message"
          />
        ) : null}

        <View className="gap-2">
          <Text accessibilityRole="header" className="font-display text-subheading text-text">
            What happened
          </Text>
          <Timeline events={order.timeline} viewer="buyer" testID="physical-order-timeline" />
        </View>
      </View>

      <Sheet
        visible={asking}
        onClose={() => setAsking(false)}
        title={words.receivedConfirmTitle}
        testID="physical-order-confirm">
        <View className="gap-4">
          <Text className="text-body text-text">{words.receivedConfirmBody}</Text>
          {confirmError ? (
            <InlineNotice
              tone="error"
              message={confirmError}
              testID="physical-order-confirm-error"
            />
          ) : null}
          <Button
            label={words.receivedConfirmYes}
            fullWidth
            loading={confirm.isPending}
            onPress={() =>
              confirm.mutate(undefined, {
                onSuccess: () => {
                  setAsking(false);
                  haptics.success();
                  toast.show(words.receivedDone, 'success');
                },
                onError: (e) => {
                  haptics.error();
                  setConfirmError(errorMessage(e));
                },
              })
            }
            testID="physical-order-confirm-yes"
          />
          <Button
            label={words.receivedConfirmNo}
            variant="secondary"
            fullWidth
            onPress={() => setAsking(false)}
            testID="physical-order-confirm-no"
          />
        </View>
      </Sheet>
    </Screen>
  );
}
