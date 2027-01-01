import type { EventTicketTypeInput, PromoCode, PromoCodeInput } from '@nexa/api-contract';
import { koboToNairaInput } from '@nexa/ui';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  CopyButton,
  EmptyState,
  Input,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Sheet,
  Text,
  Toggle,
} from '@/components';
import { Loaded, Notice } from '@/features/common/query-ui';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { money, whole } from './event-draft';
import { ownerCopy } from './owner-copy';
import { useMyEvent, usePromoCodes, useSavePromoCode } from './use-my-events';

const words = ownerCopy.promo;

const typed = (n: number | null) => (n === null ? '' : String(n));

function Form({
  eventId,
  code: c,
  types,
  onDone,
}: {
  eventId: string;
  code: PromoCode | null;
  types: EventTicketTypeInput[];
  onDone: () => void;
}) {
  const save = useSavePromoCode(eventId);
  const i = c?.input;
  const [code, setCode] = useState(c?.code ?? '');
  const [kind, setKind] = useState<'percent' | 'amount'>(i?.amountOff ? 'amount' : 'percent');
  const [percent, setPercent] = useState(typed(i?.percent ?? null));
  const [off, setOff] = useState(i?.amountOff ? koboToNairaInput(i.amountOff.amountKobo) : '');
  const [ids, setIds] = useState<string[]>(i?.ticketTypeIds ?? []);
  const [maxUses, setMaxUses] = useState(typed(i?.maxUses ?? null));
  const [maxPerPerson, setMaxPerPerson] = useState(typed(i?.maxPerPerson ?? null));
  const [active, setActive] = useState(c?.active ?? true);
  const ready = !!code.trim() && !!(kind === 'percent' ? percent : off).trim();

  const submit = () => {
    const input: PromoCodeInput = {
      code: code.trim(),
      percent: kind === 'percent' ? whole(percent) : null,
      amountOff: kind === 'amount' ? money(off) : null,
      ticketTypeIds: ids,
      maxUses: whole(maxUses),
      maxPerPerson: whole(maxPerPerson),
      endsAt: i?.endsAt ?? null,
    };
    save.mutate(
      { codeId: c?.id ?? null, active, input },
      {
        onSuccess: () => {
          toast.show(words.saved, 'success');
          onDone();
        },
      },
    );
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View className="gap-4 pb-2">
        <Input
          label={words.code}
          value={code}
          onChangeText={setCode}
          placeholder={words.codePlaceholder}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={20}
          testID="promo-code"
        />
        <SegmentedControl<'percent' | 'amount'>
          options={[
            { value: 'percent', label: words.percent },
            { value: 'amount', label: words.amount },
          ]}
          value={kind}
          onChange={setKind}
          accessibilityLabel={words.kind}
          testID="promo-kind"
        />
        {kind === 'percent' ? (
          <Input
            label={words.percentOff}
            kind="number"
            value={percent}
            onChangeText={setPercent}
            testID="promo-percent"
          />
        ) : (
          <Input
            label={words.amountOff}
            kind="amount"
            prefix="₦"
            value={off}
            onChangeText={setOff}
            testID="promo-amount"
          />
        )}
        {types.length > 1 ? (
          <View className="gap-2">
            <Text variant="label" className="text-text">
              {words.types}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <Chip
                label={words.all}
                selected={!ids.length}
                onPress={() => setIds([])}
                testID="promo-type-all"
              />
              {types.map((t) =>
                t.id ? (
                  <Chip
                    key={t.id}
                    label={t.name}
                    selected={ids.includes(t.id)}
                    accessibilityRole="checkbox"
                    onPress={() =>
                      setIds((all) =>
                        all.includes(t.id!) ? all.filter((x) => x !== t.id) : [...all, t.id!],
                      )
                    }
                    testID={`promo-type-${t.id}`}
                  />
                ) : null,
              )}
            </View>
          </View>
        ) : null}
        <Input
          label={words.maxUses}
          kind="number"
          value={maxUses}
          onChangeText={setMaxUses}
          testID="promo-max"
        />
        <Input
          label={words.maxPerPerson}
          kind="number"
          value={maxPerPerson}
          onChangeText={setMaxPerPerson}
          testID="promo-max-person"
        />
        {c ? (
          <View className="min-h-12 flex-row items-center justify-between gap-3">
            <Text className="flex-1 text-body text-text">{words.active}</Text>
            <Toggle
              value={active}
              onValueChange={setActive}
              accessibilityLabel={words.active}
              testID="promo-active"
            />
          </View>
        ) : null}
        {save.isError ? <Notice body={errorMessage(save.error)} testID="promo-error" /> : null}
        <Button
          label={words.save}
          fullWidth
          disabled={!ready}
          loading={save.isPending}
          onPress={submit}
          testID="promo-save"
        />
      </View>
    </ScrollView>
  );
}

/** /seller/events/[id]/promo-codes (R15): make, change or stop a code. The server validates it. */
export function PromoCodesScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const event = useMyEvent(id);
  const codes = usePromoCodes(id);
  const [editing, setEditing] = useState<PromoCode | 'new' | null>(null);
  const allowed = !!event.data?.can.promoCodes;
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="promo-screen"
      footer={
        allowed ? (
          <Button
            label={words.new}
            fullWidth
            onPress={() => setEditing('new')}
            testID="promo-new"
          />
        ) : undefined
      }>
      <ScreenHeader title={words.title} fallback="/seller/events" testID="promo-header" />
      <View className="gap-3 px-5 py-4">
        <Loaded query={codes} testID="promo">
          {({ data }) =>
            data.length ? (
              data.map((c) => (
                <Card key={c.id} className="gap-3" testID={`promo-${c.code}`}>
                  <View className="flex-row items-center justify-between gap-3">
                    <Text variant="subheading" className="flex-1 text-text">
                      {c.code}
                    </Text>
                    <Badge
                      label={c.stateLabel}
                      variant={c.usable ? 'success' : 'neutral'}
                      icon={c.usable ? undefined : 'pause'}
                      testID={`promo-${c.code}-state`}
                    />
                  </View>
                  <View className="gap-1">
                    <Text className="text-body-sm text-text">{c.label}</Text>
                    <Text className="text-body-sm text-text-muted">{c.usedLabel}</Text>
                  </View>
                  <View className="flex-row items-center gap-2">
                    {allowed ? (
                      <Button
                        label={words.edit}
                        variant="secondary"
                        size="sm"
                        onPress={() => setEditing(c)}
                        testID={`promo-${c.code}-edit`}
                      />
                    ) : null}
                    <CopyButton
                      value={c.code}
                      accessibilityLabel={words.copy(c.code)}
                      onCopied={() => toast.show(words.copied, 'success')}
                      testID={`promo-${c.code}-copy`}
                    />
                  </View>
                </Card>
              ))
            ) : (
              <EmptyState
                icon="pricetags-outline"
                title={words.emptyTitle}
                description={words.emptyBody}
                testID="promo-empty"
              />
            )
          }
        </Loaded>
      </View>
      <Sheet
        visible={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? words.new : words.edit}
        snapPoints={[0.85]}
        testID="promo-sheet">
        {editing && event.data ? (
          <Form
            eventId={id}
            code={editing === 'new' ? null : editing}
            types={event.data.input.ticketTypes}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}
