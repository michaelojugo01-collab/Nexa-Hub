import { SERVICE_NOTE_MAX, type SellerServiceOrder } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Badge, Button, Card, EmptyState, ErrorState, Screen, Skeleton, Text } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { DeliverSheet } from './DeliverSheet';
import { GiveBack } from './GiveBack';
import { BriefAnswers, DeliveryCard, MoneyCard, ServiceTimeline, WriteSheet } from './OrderParts';
import { SERVICE_STAGE } from './stage';
import { useSellerServiceAction, useServiceSale } from './use-services';

const words = copy.sales;

/** /seller/services/[id]: one service order for the seller: next step, brief, money, record. */
export function ServiceSaleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('services');
  const sale = useServiceSale(id);

  if (sale.data && on) return <SaleView sale={sale.data} />;
  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="service-sale">
      <ItemHeader title={words.orderTitle} testID="service-sale-header" />
      {!on ? (
        <EmptyState
          className="flex-1"
          icon="briefcase-outline"
          title={words.unavailable}
          testID="service-sale-unavailable"
        />
      ) : sale.isPending ? (
        <View className="gap-4 px-5 py-4" testID="service-sale-loading">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-40 w-full" />
        </View>
      ) : (
        <ErrorState
          variant={isOfflineError(sale.error) ? 'offline' : 'error'}
          message={errorMessage(sale.error)}
          onRetry={() => void sale.refetch()}
          testID="service-sale-error"
        />
      )}
    </Screen>
  );
}

function SaleView({ sale }: { sale: SellerServiceOrder }) {
  const info = sale.service;
  const { colors } = useTheme();
  const stage = SERVICE_STAGE[info.stage];
  const action = useSellerServiceAction(sale.id);
  const [sheet, setSheet] = useState<'deliver' | 'note' | null>(null);

  const main = info.can.deliver ? (
    <Button
      label={info.deliveries.length > 0 ? words.deliverAgain : words.deliver}
      onPress={() => {
        action.reset();
        setSheet('deliver');
      }}
      fullWidth
      testID="service-sale-deliver"
    />
  ) : info.stage === 'disputed' && info.disputeId ? (
    <Button
      label={copy.order.seeProblem}
      onPress={() => router.push({ pathname: '/disputes/[id]', params: { id: info.disputeId! } })}
      fullWidth
      testID="service-sale-problem"
    />
  ) : undefined;

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll footer={main} testID="service-sale">
      <ItemHeader title={words.orderTitle} testID="service-sale-header" />
      <View className="gap-5 px-5 pb-6 pt-4">
        <Card className="gap-3" testID="service-sale-status">
          <View className="flex-row">
            <Badge
              label={stage.label}
              variant={stage.variant}
              icon={stage.icon}
              testID="service-sale-stage"
            />
          </View>
          <Text className="text-body-lg text-text" testID="service-sale-next">
            {sale.nextAction}
          </Text>
          {info.dueLabel ? (
            <Text
              className={info.late ? 'text-body-sm text-error' : 'text-body-sm text-text-muted'}
              testID="service-sale-due">
              {info.dueLabel}
            </Text>
          ) : null}
        </Card>

        <MoneyCard
          money={info.money}
          title={info.money.state === 'refunded' ? words.refunded : words.youReceive}
          // Refunded: nothing comes to the seller, so no amount.
          showAmount={info.money.state !== 'refunded'}
          testID="service-sale-money"
        />

        <Card className="gap-1" testID="service-sale-package">
          <Text className="font-display text-label uppercase text-text-muted">{words.package}</Text>
          <Text className="font-display text-subheading text-text">{info.title}</Text>
          <Text className="text-body-sm text-text-muted">
            {`${info.package.name} · ${info.package.deliveryLabel} · ${info.package.revisionsLabel}`}
          </Text>
          {info.retainer ? (
            <Text className="text-body-sm text-text" testID="service-sale-month">
              {copy.order.month(info.retainer.cycle, info.retainer.periodLabel)}
            </Text>
          ) : null}
          <Text className="text-body-sm text-text">{`${words.buyer}: ${info.buyer.firstName}`}</Text>
        </Card>

        {info.requirements.questions.length > 0 ? (
          <View className="gap-3" testID="service-sale-brief">
            <Text accessibilityRole="header" className="font-display text-subheading text-text">
              {copy.briefForm.answersTitle}
            </Text>
            {info.requirements.submittedAt ? (
              <BriefAnswers orderId={sale.id} info={info} testID="service-sale-answers" />
            ) : (
              <Text className="text-body-sm text-text-muted">{words.waiting}</Text>
            )}
          </View>
        ) : null}

        {[...info.deliveries].reverse().map((d) => (
          <DeliveryCard
            key={d.id}
            orderId={sale.id}
            delivery={d}
            testID={`service-sale-delivery-${d.number}`}
          />
        ))}

        <View className="gap-2">
          {info.can.addNote ? (
            <Button
              label={copy.order.addNote}
              variant="secondary"
              onPress={() => {
                action.reset();
                setSheet('note');
              }}
              fullWidth
              testID="service-sale-note"
            />
          ) : null}
          {info.whatsappUrl ? (
            <Button
              label={copy.order.whatsapp}
              variant="secondary"
              icon={<Ionicons name="logo-whatsapp" size={18} color={colors.text} />}
              onPress={() => void Linking.openURL(info.whatsappUrl!)}
              fullWidth
              testID="service-sale-whatsapp"
            />
          ) : null}
        </View>

        <GiveBack sale={sale} />

        <ServiceTimeline info={info} viewer="seller" testID="service-sale-timeline" />
        {info.money.state === 'in_escrow' || info.money.state === 'released' ? (
          <Button
            label={words.seeEarnings}
            variant="ghost"
            onPress={() => router.push('/seller/earnings')}
            testID="service-sale-earnings"
          />
        ) : null}
      </View>

      <DeliverSheet
        key={`deliver-${info.deliveries.length}`}
        sale={sale}
        visible={sheet === 'deliver'}
        onClose={() => setSheet(null)}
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
        error={action.error ? errorMessage(action.error) : null}
        onSend={(text) =>
          action.mutate(
            { type: 'note', text },
            {
              onSuccess: () => {
                setSheet(null);
                haptics.success();
                toast.show(copy.note.done, 'success');
              },
            },
          )
        }
        testID="service-sale-write"
      />
    </Screen>
  );
}
