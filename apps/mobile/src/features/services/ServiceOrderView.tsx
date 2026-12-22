import {
  SERVICE_NOTE_MAX,
  SERVICE_REVISION_NOTE_MIN,
  type Order,
  type ServiceOrderInfo,
} from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Badge, Button, Card, PriceText, Screen, Sheet, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { Countdown } from './Countdown';
import { DeliveryCard, MoneyCard, ServiceTimeline, WriteSheet } from './OrderParts';
import { SERVICE_STAGE } from './stage';
import { useBuyerServiceAction } from './use-services';

const words = copy.order;
type OpenSheet = 'approve' | 'revise' | 'note' | null;

/**
 * A service order for the buyer (R9): where it is, the delivery, the countdown to automatic
 * approval, approve or ask for changes, and the record of what happened. Which buttons show is
 * the server's answer (`can`); money moves only when the server says so.
 */
export function ServiceOrderView({ order }: { order: Order }) {
  const info = order.service!;
  const { colors } = useTheme();
  const stage = SERVICE_STAGE[info.stage];
  const action = useBuyerServiceAction(order.id);
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const latest = info.deliveries.at(-1);
  const earlier = info.deliveries.slice(0, -1).reverse();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: queryKeys.order(order.id) });

  function open(which: OpenSheet) {
    action.reset();
    setSheet(which);
  }

  function run(input: Parameters<typeof action.mutate>[0], done: string) {
    action.mutate(input, {
      onSuccess: () => {
        setSheet(null);
        haptics.success();
        toast.show(done, 'success');
      },
      onError: () => haptics.error(),
    });
  }

  const error = action.error ? errorMessage(action.error) : null;
  const brief = () => router.push({ pathname: '/orders/[id]/brief', params: { id: order.id } });

  const main = info.can.approve ? (
    <Button
      label={words.approve}
      onPress={() => open('approve')}
      fullWidth
      testID="service-order-approve"
    />
  ) : info.can.submitRequirements ? (
    <Button label={words.sendBrief} onPress={brief} fullWidth testID="service-order-brief" />
  ) : info.can.pay ? (
    <Button
      label={words.pay}
      onPress={() => router.push({ pathname: '/orders/[id]/status', params: { id: order.id } })}
      fullWidth
      testID="service-order-pay"
    />
  ) : undefined;

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll footer={main} testID="service-order">
      <ItemHeader title={words.title} testID="service-order-header" />
      <View className="gap-5 px-5 pb-6 pt-4">
        <Card className="gap-3" testID="service-order-status">
          <View className="flex-row">
            <Badge
              label={stage.label}
              variant={stage.variant}
              icon={stage.icon}
              testID="service-order-stage"
            />
          </View>
          <Text className="text-body-lg text-text" testID="service-order-line">
            {info.statusLine}
          </Text>
          {info.dueLabel ? (
            <Text
              className={info.late ? 'text-body-sm text-error' : 'text-body-sm text-text-muted'}
              testID="service-order-due">
              {info.dueLabel}
            </Text>
          ) : null}
          {info.autoReleaseAt ? (
            <View className="-mb-2 flex-row items-center gap-2 border-t border-border pt-2">
              <Ionicons name="time-outline" size={18} color={colors.text} accessible={false} />
              <View className="flex-1">
                <Countdown
                  key={info.autoReleaseAt}
                  until={info.autoReleaseAt}
                  onEnd={refresh}
                  testID="service-order-countdown"
                />
              </View>
              <InfoButton explainer="service_approval" testID="service-order-countdown-info" />
            </View>
          ) : null}
        </Card>

        {latest ? (
          <DeliveryCard orderId={order.id} delivery={latest} testID="service-order-delivery" />
        ) : null}

        {info.can.requestRevision || info.stage === 'delivered' ? (
          <View className="gap-1" testID="service-order-revisions">
            {info.can.requestRevision ? (
              <Button
                label={words.revise}
                variant="secondary"
                onPress={() => open('revise')}
                fullWidth
                testID="service-order-revise"
              />
            ) : null}
            <View className="flex-row items-center">
              <Text
                className="flex-1 text-body-sm text-text-muted"
                testID="service-order-revisions-left">
                {info.revisions.label}
              </Text>
              <InfoButton explainer="service_revisions" testID="service-order-revisions-info" />
            </View>
          </View>
        ) : null}

        <MoneyCard money={info.money} title={words.money} testID="service-order-money" />
        {info.money.state === 'in_escrow' ? (
          <View className="flex-row gap-3" testID="service-order-protection">
            <Ionicons
              name="shield-checkmark-outline"
              size={20}
              color={colors.text}
              accessible={false}
            />
            <Text className="flex-1 text-body-sm text-text">{info.buyerProtection}</Text>
          </View>
        ) : null}

        <OrderedCard info={info} />

        <View className="gap-2">
          {info.can.addNote ? (
            <Button
              label={words.addNote}
              variant="secondary"
              onPress={() => open('note')}
              fullWidth
              testID="service-order-note"
            />
          ) : null}
          {info.whatsappUrl ? (
            <Button
              label={words.whatsapp}
              variant="secondary"
              icon={<Ionicons name="logo-whatsapp" size={18} color={colors.text} />}
              onPress={() => void Linking.openURL(info.whatsappUrl!)}
              fullWidth
              testID="service-order-whatsapp"
            />
          ) : null}
        </View>

        {earlier.length > 0 ? (
          <View className="gap-3" testID="service-order-earlier">
            <Text accessibilityRole="header" className="font-display text-subheading text-text">
              {words.earlier}
            </Text>
            {earlier.map((d) => (
              <DeliveryCard
                key={d.id}
                orderId={order.id}
                delivery={d}
                testID={`service-order-delivery-${d.number}`}
              />
            ))}
          </View>
        ) : null}

        <ServiceTimeline info={info} viewer="buyer" testID="service-order-timeline" />

        <View>
          {info.requirements.submittedAt && info.requirements.questions.length > 0 ? (
            <Button
              label={words.seeBrief}
              variant="ghost"
              onPress={brief}
              testID="service-order-see-brief"
            />
          ) : null}
          {order.receipt ? (
            <Button
              label={words.receipt}
              variant="ghost"
              onPress={() =>
                router.push({ pathname: '/orders/[id]/receipt', params: { id: order.id } })
              }
              testID="service-order-receipt"
            />
          ) : null}
          <Button
            label={words.help}
            variant="ghost"
            onPress={() => router.push('/orders/help')}
            testID="service-order-help"
          />
        </View>
      </View>

      <Sheet
        visible={sheet === 'approve'}
        onClose={() => setSheet(null)}
        title={copy.approve.title}
        testID="service-approve">
        <View className="gap-4 pb-2">
          <Text className="text-body text-text">{copy.approve.body}</Text>
          <View className="flex-row items-center justify-between gap-3 rounded-lg bg-surface-muted p-4">
            <Text className="flex-1 text-body-sm text-text-muted">{copy.approve.amount}</Text>
            <PriceText
              amountKobo={info.money.amount.amountKobo}
              size="lg"
              testID="service-approve-amount"
            />
          </View>
          {error ? (
            <InlineNotice tone="error" message={error} testID="service-approve-error" />
          ) : null}
          <Button
            label={copy.approve.yes}
            onPress={() => run({ type: 'approve' }, copy.approve.done)}
            loading={action.isPending}
            fullWidth
            testID="service-approve-yes"
          />
          <Button
            label={copy.approve.no}
            variant="secondary"
            onPress={() => setSheet(null)}
            fullWidth
            testID="service-approve-no"
          />
        </View>
      </Sheet>

      <WriteSheet
        key={`revise-${info.revisions.used}`}
        visible={sheet === 'revise'}
        onClose={() => setSheet(null)}
        title={copy.revise.title}
        body={copy.revise.body}
        extra={info.revisions.label}
        label={copy.revise.label}
        placeholder={copy.revise.placeholder}
        helper={copy.revise.helper(SERVICE_REVISION_NOTE_MIN)}
        sendLabel={copy.revise.send}
        minLength={SERVICE_REVISION_NOTE_MIN}
        maxLength={SERVICE_NOTE_MAX}
        pending={action.isPending}
        error={error}
        onSend={(note) => run({ type: 'revise', note }, copy.revise.done)}
        testID="service-revise"
      />
      <WriteSheet
        key={`note-${info.timeline.length}`}
        visible={sheet === 'note'}
        onClose={() => setSheet(null)}
        title={copy.note.title}
        body={copy.note.body}
        label={copy.note.label}
        sendLabel={copy.note.send}
        maxLength={SERVICE_NOTE_MAX}
        pending={action.isPending}
        error={error}
        onSend={(text) => run({ type: 'note', text }, copy.note.done)}
        testID="service-note"
      />
    </Screen>
  );
}

function OrderedCard({ info }: { info: ServiceOrderInfo }) {
  return (
    <Card className="gap-1" testID="service-order-package">
      <Text className="font-display text-label uppercase text-text-muted">{words.package}</Text>
      <Text className="font-display text-subheading text-text">{info.title}</Text>
      <Text className="text-body-sm text-text-muted">
        {`${info.package.name} · ${info.package.deliveryLabel} · ${info.package.revisionsLabel}`}
      </Text>
      {info.package.includes.map((line) => (
        <Text key={line} className="text-body-sm text-text">
          {`• ${line}`}
        </Text>
      ))}
      <Text className="text-body-sm text-text-muted">{info.seller.storeName}</Text>
    </Card>
  );
}
