import { isApiError, type MyCampaign, type PaymentMethod } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, PriceText, Screen, Text } from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { MethodChoice } from '@/features/checkout/MethodChoice';
import { openCheckoutThenStatus } from '@/features/checkout/pay';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';

import { Loaded, Notice } from './campaign-ui';
import { ownerCopy as copy } from './owner-copy';
import { useFundCampaign, useMyCampaign } from './use-my-campaigns';

const words = copy.fund;

function Form({ campaign: c }: { campaign: MyCampaign }) {
  const online = useOnline();
  const q = c.quote;
  const [method, setMethod] = useState<PaymentMethod>(q.paymentMethods[0] ?? 'bank_transfer');
  const [key, setKey] = useState(() => newIdempotencyKey('pay'));
  const fund = useFundCampaign(c.id);
  const pay = () => {
    if (fund.isPending) return;
    fund.mutate(
      { total: q.total, method, key },
      {
        onSuccess: ({ orderId, start }) => {
          setKey(newIdempotencyKey('pay'));
          // Whatever the browser says, the status screen asks the server.
          void openCheckoutThenStatus(orderId, start, { replace: true });
        },
      },
    );
  };
  const line = (label: string, kobo: number, testID: string) => (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="flex-1 text-body text-text-muted">{label}</Text>
      <PriceText amountKobo={kobo} testID={testID} />
    </View>
  );
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      footer={
        c.can.fund ? (
          <Button
            label={words.pay(formatKobo(q.total.amountKobo))}
            fullWidth
            disabled={!online}
            loading={fund.isPending}
            onPress={pay}
            testID="fund-pay"
          />
        ) : (
          <Button
            label={copy.detail.header}
            fullWidth
            onPress={() => router.back()}
            testID="fund-back"
          />
        )
      }
      testID="fund-screen">
      <ItemHeader
        title={words.title}
        subtitle={c.input.title}
        testID="fund-header"
        right={<InfoButton explainer="campaign_payments" className="-mr-3" testID="fund-info" />}
      />
      <View className="gap-6 px-5 py-5">
        {!c.can.fund ? (
          <Notice body={c.stateLine} testID="fund-closed" />
        ) : (
          <>
            <Text className="text-body text-text-muted">{words.body}</Text>
            <Card className="gap-3" testID="fund-breakdown">
              {line(words.budget, q.budget.amountKobo, 'fund-budget')}
              {line(`${copy.detail.fee} (${q.feeLabel})`, q.fee.amountKobo, 'fund-fee')}
              <View className="h-px bg-border" />
              <View className="flex-row items-end justify-between">
                <Text variant="label" className="text-text">
                  {words.total}
                </Text>
                <PriceText amountKobo={q.total.amountKobo} size="xl" testID="fund-total" />
              </View>
            </Card>
            {q.paymentNote ? <Notice body={q.paymentNote} testID="fund-note" /> : null}
            <MethodChoice
              value={method}
              onChange={(m) => {
                setMethod(m);
                setKey(newIdempotencyKey('pay'));
                fund.reset();
              }}
              methods={q.paymentMethods}
              testID="fund"
            />
            {fund.isError ? (
              <Notice
                icon="alert-circle-outline"
                title={
                  isApiError(fund.error) && fund.error.code === 'TOTAL_CHANGED'
                    ? words.changed
                    : undefined
                }
                body={errorMessage(fund.error)}
                testID="fund-error"
              />
            ) : null}
            <Text className="text-center text-caption text-text-muted">{words.secure}</Text>
          </>
        )}
      </View>
    </Screen>
  );
}

/** /seller/campaigns/[id]/pay (R14): the budget, the fee on top, the total, and Pay (F6). */
export function FundCampaignScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const campaign = useMyCampaign(id);
  if (campaign.data) return <Form campaign={campaign.data} />;
  return (
    <Screen padded={false} testID="fund-screen">
      <ItemHeader title={words.title} />
      <View className="px-5">
        <Loaded query={campaign} testID="fund">
          {() => null}
        </Loaded>
      </View>
    </Screen>
  );
}
