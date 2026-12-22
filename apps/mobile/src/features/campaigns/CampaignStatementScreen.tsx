import type { CampaignStatement, Money } from '@nexa/api-contract';
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Badge, Card, EmptyState, Screen, Text } from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';
import { dateTime } from '@/features/checkout/order-ui';
import { Amount } from '@/features/earnings/Amount';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useFeatureFlag } from '@/lib/flags';

import { Loaded, Section } from './campaign-ui';
import { ownerCopy } from './owner-copy';
import { useCampaignStatement } from './use-my-campaigns';

const words = ownerCopy.statement;

function Details({ statement: s }: { statement: CampaignStatement }) {
  const row = (label: string, value: Money, id: string) => (
    <View className="flex-row items-center justify-between gap-3">
      <Text className="flex-1 text-body text-text-muted">{label}</Text>
      <Amount value={value} testID={`statement-${id}`} />
    </View>
  );
  return (
    <View className="gap-6 py-5">
      <View className="items-start gap-2">
        <Badge
          label={s.final ? words.final : words.soFar}
          variant={s.final ? 'success' : 'warning'}
          testID="statement-status"
        />
        <View className="flex-row items-center justify-between gap-2">
          <Text accessibilityRole="header" className="flex-1 font-display text-title text-text">
            {s.title}
          </Text>
          <InfoButton explainer="campaign_settlement" className="-mr-3" testID="statement-info" />
        </View>
        <Text className="text-body text-text-muted">{s.note}</Text>
      </View>
      {/* The five totals are the server's and always agree; nothing is added up here. */}
      <Card className="gap-3" testID="statement-totals">
        {row(words.paidIn, s.paidIn, 'paid-in')}
        <View className="h-px bg-border" />
        {row(words.creators, s.paidToCreators, 'creators')}
        {row(words.fee, s.nexaFee, 'fee')}
        {row(words.refunded, s.refunded, 'refunded')}
        {row(words.held, s.held, 'held')}
      </Card>
      <Section title={words.lines}>
        <Card flush className="px-4">
          {s.lines.map((l, i) => (
            <View
              key={l.id}
              className={i ? 'flex-row gap-3 border-t border-border py-3' : 'flex-row gap-3 py-3'}
              testID={`statement-line-${l.id}`}>
              <View className="flex-1 gap-0.5">
                <Text variant="label" className="text-text">
                  {l.label}
                </Text>
                {l.detail ? <Text className="text-body-sm text-text-muted">{l.detail}</Text> : null}
                <Text className="text-caption text-text-muted">{dateTime(l.at)}</Text>
              </View>
              <View className="items-end gap-0.5">
                <Amount value={l.amount} />
                <Text className="text-caption text-text-muted">{words.direction[l.direction]}</Text>
              </View>
            </View>
          ))}
        </Card>
      </Section>
    </View>
  );
}

/** /seller/campaigns/[id]/statement (R14): every naira that came in and where it went. */
export function CampaignStatementScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('campaigns');
  const statement = useCampaignStatement(id);
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);
  return (
    <Screen scroll padded={false} edges={['top', 'bottom']} testID="campaign-statement-screen">
      <ItemHeader title={words.header} testID="campaign-statement-header" />
      <View className="px-5">
        {on ? (
          <Loaded query={statement} testID="campaign-statement">
            {(data) => <Details statement={data} />}
          </Loaded>
        ) : (
          <EmptyState icon="megaphone-outline" title={ownerCopy.off} />
        )}
      </View>
    </Screen>
  );
}
