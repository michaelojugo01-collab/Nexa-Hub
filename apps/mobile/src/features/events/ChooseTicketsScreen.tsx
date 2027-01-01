import {
  isApiError,
  type EventTicketType,
  type HostedEvent,
  type TicketQuote,
} from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  DetailRow,
  IconButton,
  Input,
  PriceText,
  Screen,
  ScreenHeader,
  Text,
} from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { Loaded, Notice } from '@/features/common/query-ui';
import { GuestGate } from '@/features/guest/GuestGate';
import { errorMessage } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { track } from '@/lib/analytics';
import { haptics } from '@/lib/haptics';

import { copy } from './copy';
import { useEvent, useReserveTickets, useSignedIn, useTicketQuote } from './use-events';

const words = copy.choose;

function Stepper({
  type: t,
  value,
  onChange,
}: {
  type: EventTicketType;
  value: number;
  onChange: (value: number) => void;
}) {
  const id = `choose-${t.id}`;
  const step = (next: number) => {
    haptics.selection();
    onChange(next);
  };
  return (
    <View className="flex-row items-center gap-1">
      <IconButton
        icon="remove-circle-outline"
        accessibilityLabel={words.remove(t.name)}
        disabled={value === 0}
        onPress={() => step(value - 1)}
        testID={`${id}-less`}
      />
      <Text
        variant="subheading"
        className="min-w-6 text-center text-text"
        accessibilityLabel={words.count(value, t.name)}
        accessibilityLiveRegion="polite"
        testID={`${id}-count`}>
        {value}
      </Text>
      <IconButton
        icon="add-circle-outline"
        accessibilityLabel={words.add(t.name)}
        disabled={value >= t.maxQuantity}
        onPress={() => step(value + 1)}
        testID={`${id}-more`}
      />
    </View>
  );
}

function TypeRow({
  type: t,
  value,
  onChange,
}: {
  type: EventTicketType;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <Card className="gap-2" testID={`choose-${t.id}`}>
      <View className="flex-row items-center gap-3">
        <View className="flex-1 gap-0.5">
          <Text variant="label" className="text-text">
            {t.name}
          </Text>
          <Text className="text-body-sm text-text">{t.priceLabel}</Text>
          {t.seatsLabel ? (
            <Text className="text-caption text-text-muted">{t.seatsLabel}</Text>
          ) : null}
        </View>
        {t.maxQuantity > 0 ? <Stepper type={t} value={value} onChange={onChange} /> : null}
      </View>
      {t.earlyBirdLabel ? <Text className="text-caption text-text">{t.earlyBirdLabel}</Text> : null}
      {t.availabilityLabel ? (
        <Text className="text-caption text-text-muted" testID={`choose-${t.id}-availability`}>
          {t.availabilityLabel}
        </Text>
      ) : null}
    </Card>
  );
}

/** The server's price for this choice: lines, discount, total. Nothing is added up here. */
export function QuoteSummary({ quote: q, testID }: { quote: TicketQuote; testID: string }) {
  return (
    <Card className="gap-3" testID={testID}>
      {q.lines.map((l) => (
        <View key={l.ticketTypeId} className="gap-0.5">
          <DetailRow label={`${l.quantity} × ${l.name}`}>
            {l.total.amountKobo ? (
              <PriceText amountKobo={l.total.amountKobo} size="sm" />
            ) : (
              <Text className="text-body-sm text-text">{words.free}</Text>
            )}
          </DetailRow>
          {l.note ? <Text className="text-caption text-text-muted">{l.note}</Text> : null}
        </View>
      ))}
      {q.discount ? (
        <>
          <DetailRow label={words.subtotal}>
            <PriceText amountKobo={q.subtotal.amountKobo} size="sm" />
          </DetailRow>
          <DetailRow label={words.discount(q.promo?.code ?? '')} testID={`${testID}-discount`}>
            <View className="flex-row items-center">
              <Text className="text-body-sm text-text">−</Text>
              <PriceText amountKobo={q.discount.amountKobo} size="sm" />
            </View>
          </DetailRow>
        </>
      ) : null}
      <DetailRow label={words.total} strong testID={`${testID}-total`}>
        <Text variant="subheading" className="text-text">
          {q.totalLabel}
        </Text>
      </DetailRow>
    </Card>
  );
}

function Form({ event: e }: { event: HostedEvent }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [promoOpen, setPromoOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const reserve = useReserveTickets(e.id);

  const items = e.ticketTypes
    .map((t) => ({ ticketTypeId: t.id, quantity: counts[t.id] ?? 0 }))
    .filter((i) => i.quantity > 0);
  const selection = { items, promoCode };
  const quote = useTicketQuote(e.id, selection);
  const q = items.length ? quote.data : undefined;
  const ready = !!q && !quote.isPlaceholderData && !quote.isError;

  // One key per attempt: the same choice at the same price asks for the same places.
  const attempt = useRef({ slot: '', key: '' });
  const keyFor = (slot: string) => {
    if (attempt.current.slot !== slot) {
      attempt.current = { slot, key: newIdempotencyKey('tickets') };
    }
    return attempt.current.key;
  };

  const next = () => {
    if (!q) return;
    const body = { ...selection, expectedTotal: q.total };
    reserve.mutate(
      { body, key: keyFor(JSON.stringify(body)) },
      {
        onSuccess: (r) => {
          attempt.current = { slot: '', key: '' };
          track('ticket_checkout_started', { eventId: e.id });
          router.push({ pathname: '/tickets/checkout/[id]', params: { id: r.id } });
        },
        onError: (error) => {
          // A lost answer keeps its key: trying again asks for the same places, not new ones.
          if (!(isApiError(error) && error.isNetworkError)) attempt.current = { slot: '', key: '' };
          // Places or prices moved: ask for both again and show what the server says now.
          void queryClient.invalidateQueries({ queryKey: queryKeys.event(e.id) });
          void queryClient.invalidateQueries({ queryKey: queryKeys.ticketQuotes(e.id) });
          if (isApiError(error) && error.code.startsWith('PROMO_')) setPromoOpen(true);
        },
      },
    );
  };

  const problem = reserve.isError
    ? isApiError(reserve.error) && reserve.error.code === 'PRICE_CHANGED'
      ? words.priceChanged
      : errorMessage(reserve.error)
    : quote.isError
      ? errorMessage(quote.error)
      : null;

  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="choose-screen"
      footer={
        e.canBuy ? (
          <Button
            label={items.length ? words.next : words.pick}
            fullWidth
            disabled={!ready}
            loading={reserve.isPending || (items.length > 0 && quote.isFetching && !quote.isError)}
            onPress={next}
            testID="choose-next"
          />
        ) : undefined
      }>
      <ScreenHeader title={words.title} fallback="/events" testID="choose-header" />
      <View className="gap-4 px-5 py-4">
        <View className="gap-1">
          <Text variant="subheading" className="text-text">
            {e.title}
          </Text>
          <Text className="text-body-sm text-text-muted">{e.whenLabel}</Text>
        </View>
        {!e.canBuy && e.buyBlock ? (
          <Notice body={e.buyBlock.message} testID="choose-block" />
        ) : null}
        {e.ticketTypes.map((t) => (
          <TypeRow
            key={t.id}
            type={t}
            value={counts[t.id] ?? 0}
            onChange={(n) => {
              reserve.reset();
              setCounts((c) => ({ ...c, [t.id]: n }));
            }}
          />
        ))}
        {!e.canBuy ? null : promoOpen ? (
          <View className="gap-2">
            <Input
              label={words.promo}
              value={typed}
              onChangeText={setTyped}
              autoCapitalize="characters"
              autoCorrect={false}
              error={
                promoCode && q?.promoProblem && !quote.isPlaceholderData
                  ? q.promoProblem.message
                  : undefined
              }
              helper={q?.promo?.label}
              testID="choose-promo"
            />
            <View className="flex-row gap-2">
              <Button
                label={words.promoApply}
                variant="secondary"
                size="sm"
                disabled={!typed.trim() || !items.length}
                onPress={() => setPromoCode(typed.trim())}
                testID="choose-promo-apply"
              />
              {promoCode ? (
                <Button
                  label={words.promoRemove}
                  variant="ghost"
                  size="sm"
                  onPress={() => {
                    setPromoCode(null);
                    setTyped('');
                  }}
                  testID="choose-promo-remove"
                />
              ) : null}
            </View>
          </View>
        ) : (
          <Button
            label={words.promoAdd}
            variant="ghost"
            size="sm"
            className="-ml-4 self-start"
            onPress={() => setPromoOpen(true)}
            testID="choose-promo-open"
          />
        )}
        {q ? <QuoteSummary quote={q} testID="choose-quote" /> : null}
        {problem ? <Notice body={problem} testID="choose-error" /> : null}
      </View>
    </Screen>
  );
}

/** /events/[id]/tickets (R15): how many of what, a promo code, and the server's total. */
export function ChooseTicketsScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const event = useEvent(id);
  const signedIn = useSignedIn();
  if (!signedIn) {
    return <GuestGate reason="ticket" returnTo={`/events/${id}/tickets`} testID="guest-tickets" />;
  }
  if (event.data) return <Form event={event.data} />;
  return (
    <Screen padded={false} testID="choose-screen">
      <ScreenHeader title={words.title} fallback="/events" testID="choose-header" />
      <View className="px-5">
        <Loaded query={event} testID="choose">
          {() => null}
        </Loaded>
      </View>
    </Screen>
  );
}
