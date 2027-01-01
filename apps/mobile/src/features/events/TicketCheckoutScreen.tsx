import type {
  EventQuestion,
  Order,
  PaymentMethod,
  TicketReservation,
  TicketSeat,
} from '@nexa/api-contract';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, EmptyState, Input, Screen, ScreenHeader, Sheet, Text } from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { MethodChoice } from '@/features/checkout/MethodChoice';
import { payAndOpenCheckout } from '@/features/checkout/pay';
import { DocumentsTick, Loaded, Notice, Section } from '@/features/common/query-ui';
import { TickBox } from '@/features/legal/TickBox';
import { errorMessage } from '@/lib/api/error-message';
import { secureStorage } from '@/lib/auth/secure-storage';
import { appVersion } from '@/features/legal/use-legal';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

import { QuoteSummary } from './ChooseTicketsScreen';
import { copy } from './copy';
import { IconLine } from './event-ui';
import { useHoldClock } from './use-hold-clock';
import { useReleaseReservation, useTicketCheckout, useTicketReservation } from './use-events';

const words = copy.checkout;

function Names({
  seats,
  required,
  names,
  tried,
  onChange,
}: {
  seats: TicketSeat[];
  required: boolean;
  names: Record<string, string>;
  tried: boolean;
  onChange: (seatId: string, name: string) => void;
}) {
  const me = useAuthStore((s) => s.user?.displayName);
  const first = seats[0];
  return (
    <Section title={words.names}>
      <Text className="text-body-sm text-text-muted">{words.namesBody}</Text>
      {me && first && !names[first.id] ? (
        <Button
          label={words.me}
          variant="secondary"
          size="sm"
          className="self-start"
          onPress={() => onChange(first.id, me)}
          testID="checkout-use-my-name"
        />
      ) : null}
      {seats.map((s) => (
        <Input
          key={s.id}
          kind="name"
          label={seats.length > 1 ? s.label : words.name}
          value={names[s.id] ?? ''}
          onChangeText={(t) => onChange(s.id, t)}
          error={
            tried && required && (names[s.id] ?? '').trim().length < 2 ? words.needName : undefined
          }
          testID={`checkout-name-${s.id}`}
        />
      ))}
    </Section>
  );
}

function Question({
  question: q,
  value,
  tried,
  onChange,
}: {
  question: EventQuestion;
  value: string;
  tried: boolean;
  onChange: (value: string) => void;
}) {
  const error = tried && q.required && !value.trim() ? words.needAnswer : undefined;
  if (q.kind === 'text') {
    return (
      <Input
        label={q.label}
        value={value}
        onChangeText={onChange}
        helper={q.required ? undefined : words.optional}
        error={error}
        testID={`checkout-question-${q.id}`}
      />
    );
  }
  return (
    <View className="gap-2" testID={`checkout-question-${q.id}`}>
      <Text className="text-body-sm text-text">{q.label}</Text>
      <View className="flex-row flex-wrap gap-2">
        {q.options.map((o, i) => (
          <Chip
            key={o}
            label={o}
            selected={value === o}
            onPress={() => onChange(value === o ? '' : o)}
            testID={`checkout-question-${q.id}-${i}`}
          />
        ))}
      </View>
      {error ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Form({
  reservation: r,
  arrivedAt,
}: {
  reservation: TicketReservation;
  arrivedAt: number;
}) {
  const [names, setNames] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [ofAge, setOfAge] = useState(false);
  const [contacts, setContacts] = useState(false);
  const versions = r.documents.map((d) => `${d.id}:${d.version}`).join();
  const [ticked, setTicked] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [tried, setTried] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<unknown>(null);
  const checkout = useTicketCheckout(r.id);
  const release = useReleaseReservation(r.id);
  const reservation = useTicketReservation(r.id);
  const left = useHoldClock(r.secondsLeft, arrivedAt, () => void reservation.refetch());
  const key = useRef(newIdempotencyKey('ticket-checkout'));
  const order = useRef<Order | null>(null);

  useEffect(() => {
    void secureStorage.getLastPaymentMethod().then((m) => {
      if (m === 'card' || m === 'bank_transfer' || m === 'ussd') setMethod(m);
    });
  }, []);

  const free = r.quote.free;
  const accepted = !r.documents.length || ticked === versions;
  const complete =
    (!r.attendeeNamesRequired || r.seats.every((s) => (names[s.id] ?? '').trim().length > 1)) &&
    r.questions.every((q) => !q.required || (answers[q.id] ?? '').trim());

  async function pay(o: Order) {
    order.current = o;
    setPaying(true);
    setPayError(null);
    try {
      await payAndOpenCheckout(o, method, { replace: true });
    } catch (error) {
      setPayError(error);
    } finally {
      setPaying(false);
    }
  }

  const submit = () => {
    setTried(true);
    if (!complete) {
      toast.show(words.missing, 'error');
      return;
    }
    // The order exists already; only starting the payment failed.
    if (order.current) return void pay(order.current);
    checkout.mutate(
      {
        key: key.current,
        body: {
          attendees: r.seats.flatMap((s) => {
            const name = (names[s.id] ?? '').trim();
            return name ? [{ seatId: s.id, name }] : [];
          }),
          answers: r.questions.flatMap((q) => {
            const answer = (answers[q.id] ?? '').trim();
            return answer ? [{ questionId: q.id, answer }] : [];
          }),
          shareContacts: contacts,
          confirmAge: ofAge,
          acceptances: r.documents.map((d) => ({ documentId: d.id, version: d.version })),
          appVersion: appVersion(),
        },
      },
      {
        onSuccess: (done) => {
          if (done.order) void pay(done.order);
          else {
            router.replace({
              pathname: '/tickets/ready',
              params: { ids: done.ticketIds.join(',') },
            });
          }
        },
        // The next try is a new request with what changed.
        onError: () => {
          key.current = newIdempotencyKey('ticket-checkout');
        },
      },
    );
  };

  const problem = checkout.error ?? payError;
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="ticket-checkout"
      footer={
        <View className="gap-2">
          <Text
            className="text-center text-body-sm text-text"
            accessibilityLiveRegion="none"
            testID="checkout-held">
            {words.held(left)}
          </Text>
          <Button
            label={free ? words.free : words.pay(r.quote.totalLabel)}
            fullWidth
            disabled={!accepted || (!!r.ageNote && !ofAge)}
            loading={checkout.isPending || paying}
            onPress={submit}
            testID="checkout-pay"
          />
        </View>
      }>
      <ScreenHeader
        title={free ? words.freeTitle : words.title}
        onBack={() => setLeaving(true)}
        testID="ticket-checkout-header"
      />
      <View className="gap-6 px-5 py-4">
        <View className="gap-1.5">
          <Text variant="subheading" className="text-text">
            {r.event.title}
          </Text>
          <IconLine icon="calendar-outline" text={r.event.whenLabel} />
          <IconLine icon="location-outline" text={r.event.place.label} />
        </View>
        <QuoteSummary quote={r.quote} testID="checkout-quote" />
        {r.attendeeNamesRequired || r.seats.length > 1 ? (
          <Names
            seats={r.seats}
            required={r.attendeeNamesRequired}
            names={names}
            tried={tried}
            onChange={(id, name) => setNames((n) => ({ ...n, [id]: name }))}
          />
        ) : null}
        {r.questions.length ? (
          <Section title={words.questions}>
            {r.questions.map((q) => (
              <Question
                key={q.id}
                question={q}
                value={answers[q.id] ?? ''}
                tried={tried}
                onChange={(a) => setAnswers((all) => ({ ...all, [q.id]: a }))}
              />
            ))}
          </Section>
        ) : null}
        {free ? null : (
          <Section title={words.method}>
            <MethodChoice value={method} onChange={setMethod} testID="ticket" />
          </Section>
        )}
        <Section title={words.refunds}>
          <Text variant="label" className="text-text">
            {r.refundPolicy.label}
          </Text>
          <Text className="text-body-sm text-text-muted">{r.refundPolicy.description}</Text>
        </Section>
        <View>
          {r.ageNote ? (
            <>
              <Notice body={r.ageNote} icon="id-card-outline" testID="checkout-age-note" />
              <TickBox
                checked={ofAge}
                onChange={setOfAge}
                label={words.ageTick}
                testID="checkout-age"
              />
            </>
          ) : null}
          <TickBox
            checked={contacts}
            onChange={setContacts}
            label={words.contactTick}
            testID="checkout-contacts"
          />
          <Text className="text-caption text-text-muted">{r.contactNote}</Text>
        </View>
        {r.documents.length ? (
          <DocumentsTick
            documents={r.documents}
            label={words.termsTick}
            ticked={ticked === versions}
            onTick={(on) => setTicked(on ? versions : null)}
            testID="ticket-terms"
          />
        ) : null}
        {problem ? <Notice body={errorMessage(problem)} testID="checkout-error" /> : null}
      </View>
      <Sheet
        visible={leaving}
        onClose={() => setLeaving(false)}
        title={words.leaveTitle}
        testID="checkout-leave">
        <View className="gap-3">
          <Text className="text-body text-text">{words.leaveBody}</Text>
          <Button
            label={words.stay}
            fullWidth
            onPress={() => setLeaving(false)}
            testID="checkout-stay"
          />
          <Button
            label={words.leave}
            variant="ghost"
            fullWidth
            loading={release.isPending}
            onPress={() =>
              // Whatever happens, they can go: the places free themselves when the time is up.
              release.mutate(undefined, {
                onSettled: () => {
                  setLeaving(false);
                  router.back();
                },
              })
            }
            testID="checkout-leave-confirm"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

/**
 * /tickets/checkout/[id] (R15): the reservation the server holds. Names, questions, age, terms,
 * then pay (F6's checkout and status screen) or, when it's free, the tickets at once.
 */
export function TicketCheckoutScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const query = useTicketReservation(id);
  const r = query.data;
  if (r?.state === 'held') {
    return <Form key={r.id} reservation={r} arrivedAt={query.dataUpdatedAt} />;
  }
  // An order was made: whether it's paid is its status screen's question.
  if (r?.orderId && (r.state === 'paying' || r.state === 'used')) {
    return <Redirect href={{ pathname: '/orders/[id]/status', params: { id: r.orderId } }} />;
  }
  if (r?.state === 'used') return <Redirect href="/tickets" />;
  return (
    <Screen padded={false} testID="ticket-checkout">
      <ScreenHeader title={words.title} fallback="/events" testID="ticket-checkout-header" />
      {r ? (
        <EmptyState
          icon="time-outline"
          title={words.expiredTitle}
          description={words.expiredBody}
          actionLabel={words.again}
          onAction={() =>
            router.replace({ pathname: '/events/[id]/tickets', params: { id: r.event.id } })
          }
          testID="checkout-expired"
        />
      ) : (
        <View className="px-5">
          <Loaded query={query} testID="ticket-checkout">
            {() => null}
          </Loaded>
        </View>
      )}
    </Screen>
  );
}
