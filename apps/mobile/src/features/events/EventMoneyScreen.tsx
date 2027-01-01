import type { EventMoney, EventMoneyRow } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  DetailRow,
  ProgressBar,
  Screen,
  ScreenHeader,
  Sheet,
  Text,
} from '@/components';
import { Loaded, Notice, Section } from '@/features/common/query-ui';
import { Amount } from '@/features/earnings/Amount';
import { useHideAmounts } from '@/features/earnings/hide-amounts';
import { InfoButton } from '@/features/guidance/InfoButton';
import { errorMessage } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';

import { ownerCopy } from './owner-copy';
import { useEventMoney, useRequestEarlyPayout } from './use-my-events';

const words = ownerCopy.money;
const HIDDEN = '••••';

/** The server's lines as they came: label, value, note. "Hide amounts" covers amounts here too. */
function Rows({
  rows,
  secret,
  testID,
}: {
  rows: EventMoneyRow[];
  secret: boolean;
  testID: string;
}) {
  const hidden = useHideAmounts((s) => s.hidden) && secret;
  return (
    <>
      {rows.map((r) => (
        <View key={r.key} className="gap-0.5" testID={`${testID}-${r.key}`}>
          <DetailRow label={r.label}>
            <Text className="text-body-sm text-text">{hidden ? HIDDEN : r.value}</Text>
          </DetailRow>
          {r.note && !hidden ? (
            <Text className="text-caption text-text-muted">{r.note}</Text>
          ) : null}
        </View>
      ))}
    </>
  );
}

function EarlyPayout({ id, early: e }: { id: string; early: NonNullable<EventMoney['early']> }) {
  const [open, setOpen] = useState(false);
  const request = useRequestEarlyPayout(id);
  const close = () => {
    setOpen(false);
    request.reset();
  };
  return (
    <Section title={words.early}>
      <Card className="gap-4" testID="event-early">
        {e.canRequest ? (
          <View className="gap-1">
            <Text className="text-body-sm text-text-muted">{words.earlyAvailable}</Text>
            <Amount value={e.available} size="xl" testID="event-early-available" />
          </View>
        ) : null}
        <Text className="text-body-sm text-text" testID="event-early-label">
          {e.label}
        </Text>
        {e.waiting ? (
          <DetailRow label={words.earlyWaiting}>
            <Amount value={e.waiting} testID="event-early-waiting" />
          </DetailRow>
        ) : null}
        {e.taken ? (
          <DetailRow label={words.earlyTaken}>
            <Amount value={e.taken} testID="event-early-taken" />
          </DetailRow>
        ) : null}
        {e.canRequest ? (
          <Button
            label={words.earlyRequest}
            fullWidth
            onPress={() => setOpen(true)}
            testID="event-early-request"
          />
        ) : null}
      </Card>
      <Sheet visible={open} onClose={close} title={words.earlyTitle} testID="event-early-sheet">
        <View className="gap-4 pb-2">
          <Amount value={e.available} size="xl" testID="event-early-amount" />
          <View className="gap-2">
            {e.rules.map((r) => (
              <Text key={r} className="text-body-sm text-text">
                • {r}
              </Text>
            ))}
          </View>
          {request.isError ? (
            <Text className="text-body-sm text-error" testID="event-early-error">
              {errorMessage(request.error)}
            </Text>
          ) : null}
          <Button
            label={words.earlyConfirm}
            fullWidth
            loading={request.isPending}
            onPress={() =>
              request.mutate(e.available, {
                onSuccess: (m) => {
                  close();
                  haptics.success();
                  toast.show(m.early?.waiting ? words.earlySent : words.earlyPaid, 'success');
                },
              })
            }
            testID="event-early-confirm"
          />
          <Button
            label={words.earlyKeep}
            variant="ghost"
            fullWidth
            disabled={request.isPending}
            onPress={close}
            testID="event-early-keep"
          />
        </View>
      </Sheet>
    </Section>
  );
}

const STATEMENT_LOOK = {
  waiting: { variant: 'neutral', icon: 'time' },
  frozen: { variant: 'warning' },
  checking: { variant: 'warning', icon: 'search' },
  settled: { variant: 'success' },
} as const;
const STATEMENT_WORD = {
  waiting: 'Not paid yet',
  frozen: 'On hold',
  checking: 'Being checked',
  settled: 'Settled',
} as const;

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <Section title={title}>
    <Card className="gap-3">{children}</Card>
  </Section>
);

function MoneyView({ id, money: m }: { id: string; money: EventMoney }) {
  const s = m.statement;
  return (
    <View className="gap-6 px-5 py-4">
      {m.owedLabel ? (
        <Notice body={m.owedLabel} icon="alert-circle-outline" testID="event-money-owed" />
      ) : null}
      <Block title={words.sales}>
        <Rows rows={m.rows} secret testID="event-money" />
        {s.state !== 'settled' ? (
          <DetailRow label={words.held} strong>
            <Amount value={m.held} testID="event-money-held" />
          </DetailRow>
        ) : null}
      </Block>
      {m.early ? <EarlyPayout id={id} early={m.early} /> : null}
      <Section title={words.statement}>
        <Card className="gap-3" testID="event-statement">
          <Badge
            label={STATEMENT_WORD[s.state]}
            {...STATEMENT_LOOK[s.state]}
            className="self-start"
            testID="event-statement-state"
          />
          <Text className="text-body-sm text-text">{s.label}</Text>
          <Rows rows={s.rows} secret testID="event-statement" />
          <DetailRow label={words.paid} strong>
            <Amount value={s.paid} testID="event-statement-paid" />
          </DetailRow>
          <Button
            label={words.earnings}
            variant="secondary"
            size="sm"
            className="self-start"
            onPress={() => router.push('/seller/earnings')}
            testID="event-statement-earnings"
          />
        </Card>
      </Section>
      {m.tiers.length ? (
        <Block title={words.tiers}>
          {m.tiers.map((t) => (
            <View key={t.ticketTypeId} className="gap-1.5">
              <DetailRow label={t.name}>
                <Text className="text-body-sm text-text">{t.label}</Text>
              </DetailRow>
              <ProgressBar
                percent={t.percent}
                label={`${t.name}, ${t.label}`}
                testID={`event-tier-${t.ticketTypeId}`}
              />
            </View>
          ))}
        </Block>
      ) : null}
      {m.promos.length ? (
        <Block title={words.promos}>
          <Rows rows={m.promos} secret={false} testID="event-promo" />
        </Block>
      ) : null}
      <Block title={words.sources}>
        <DetailRow label={words.views}>
          <Text className="text-body-sm text-text" testID="event-views">
            {m.viewsLabel}
          </Text>
        </DetailRow>
        <Rows rows={m.sources} secret={false} testID="event-source" />
      </Block>
    </View>
  );
}

/** /seller/events/[id]/money (R15): every figure as the server sent it, equal to Earnings. */
export function EventMoneyScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const money = useEventMoney(id);
  const loadHidden = useHideAmounts((s) => s.load);
  useEffect(() => void loadHidden(), [loadHidden]);
  return (
    <Screen scroll padded={false} edges={['top', 'bottom']} testID="event-money-screen">
      <ScreenHeader
        title={words.title}
        fallback="/seller/events"
        right={<InfoButton explainer="event_money" className="-mr-3" testID="event-money-info" />}
        testID="event-money-header"
      />
      {money.data ? (
        <MoneyView id={id} money={money.data} />
      ) : (
        <View className="px-5">
          <Loaded query={money} testID="event-money-load">
            {() => null}
          </Loaded>
        </View>
      )}
    </Screen>
  );
}
