import type { EventOptions, MyEvent } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Button,
  Card,
  Chip,
  EditRow,
  IconButton,
  Input,
  ListItem,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Sheet,
  StepProgress,
  Text,
  Toggle,
} from '@/components';
import { DocumentsTick, Loaded, Notice, Section } from '@/features/common/query-ui';
import { track } from '@/lib/analytics';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { DateTimeField, dateTimeLabel } from './DateTimeField';
import {
  draftOf,
  inputOf,
  newQuestion,
  newTicket,
  STEP_OF,
  withIds,
  type EventDraft,
  type QuestionDraft,
  type TicketDraft,
} from './event-draft';
import { EventCover } from './event-ui';
import { pickEventImage } from './image-upload';
import { RadioCard } from './NewEventScreen';
import { ownerCopy } from './owner-copy';
import { useEventOptions } from './use-events';
import {
  useAddEventImage,
  useMyEvent,
  useRemoveEventImage,
  useSubmitEvent,
  useUpdateEvent,
  versionOf,
} from './use-my-events';

const copy = ownerCopy.editor;
const LAST = ownerCopy.steps.length;

type StepProps = {
  event: MyEvent;
  options: EventOptions;
  draft: EventDraft;
  set: (patch: Partial<EventDraft>) => void;
  problem: (field: string) => string | undefined;
};

function Title({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="font-display text-title text-text">
      {children}
    </Text>
  );
}
function Problem({ message, testID }: { message?: string; testID?: string }) {
  return message ? (
    <Text className="text-body-sm text-error" testID={testID}>
      {message}
    </Text>
  ) : null;
}
function Switch({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  testID: string;
}) {
  return (
    <View className="min-h-12 flex-row items-center justify-between gap-3">
      <Text className="flex-1 text-body text-text">{label}</Text>
      <Toggle value={value} onValueChange={onChange} accessibilityLabel={label} testID={testID} />
    </View>
  );
}

function Pictures({ event: e, options, problem }: StepProps) {
  const w = copy.details;
  const add = useAddEventImage(e.id);
  const remove = useRemoveEventImage(e.id);
  const cover = e.images.find((i) => i.kind === 'cover');
  const photos = e.images.filter((i) => i.kind === 'photo');
  const failed = (error: unknown) => toast.show(errorMessage(error), 'error');
  const pick = async (kind: 'cover' | 'photo') => {
    const image = await pickEventImage(kind);
    if (image) add.mutate({ kind, image }, { onError: failed });
  };
  const busy = (kind: string) => add.isPending && add.variables.kind === kind;
  return (
    <>
      <View className="gap-2">
        <Text variant="label" className="text-text">
          {w.cover}
        </Text>
        {cover?.url ? (
          <EventCover uri={cover.url} className="aspect-4/3 w-full rounded-lg" />
        ) : null}
        <Button
          label={cover?.url ? w.changeCover : w.addCover}
          variant="secondary"
          loading={busy('cover')}
          disabled={add.isPending}
          onPress={() => void pick('cover')}
          testID="event-editor-cover"
        />
        <Problem message={problem('cover')} testID="event-editor-cover-error" />
      </View>
      <View className="gap-2">
        <Text variant="label" className="text-text">
          {w.photos}
        </Text>
        {photos.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View className="flex-row gap-2">
              {photos.map((p, i) => (
                <View key={p.id}>
                  <Image
                    source={p.url ? { uri: p.url } : undefined}
                    contentFit="cover"
                    accessible={false}
                    className="h-24 w-24 rounded-md bg-surface-muted"
                  />
                  <IconButton
                    icon="close"
                    variant="filled"
                    accessibilityLabel={w.removePhoto(i + 1)}
                    disabled={remove.isPending}
                    onPress={() => remove.mutate(p.id, { onError: failed })}
                    className="absolute right-0 top-0"
                    testID={`event-editor-photo-remove-${i}`}
                  />
                </View>
              ))}
            </View>
          </ScrollView>
        ) : null}
        {photos.length < options.limits.gallery ? (
          <Button
            label={w.addPhoto}
            variant="ghost"
            size="sm"
            className="self-start"
            loading={busy('photo')}
            disabled={add.isPending}
            onPress={() => void pick('photo')}
            testID="event-editor-photo"
          />
        ) : null}
      </View>
    </>
  );
}

function DetailsStep(props: StepProps) {
  const { options, draft: d, set, problem } = props;
  const w = copy.details;
  return (
    <>
      <Title>{w.title}</Title>
      <Input
        label={w.name}
        value={d.title}
        onChangeText={(title) => set({ title })}
        placeholder={w.namePlaceholder}
        maxLength={80}
        error={problem('title')}
        testID="event-editor-title"
      />
      <View className="gap-2">
        <Text variant="label" className="text-text">
          {w.category}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {options.categories.map((c) => (
            <Chip
              key={c.key}
              label={c.label}
              selected={d.categorySlug === c.key}
              onPress={() => set({ categorySlug: c.key })}
              testID={`event-editor-category-${c.key}`}
            />
          ))}
        </View>
        <Problem message={problem('categorySlug')} />
      </View>
      <Input
        label={w.about}
        value={d.description}
        onChangeText={(description) => set({ description })}
        multiline
        maxLength={3000}
        error={problem('description')}
        testID="event-editor-description"
      />
      <Pictures {...props} />
      <Input
        label={w.lineup}
        value={d.lineup}
        onChangeText={(lineup) => set({ lineup })}
        helper={w.lineupHelper}
        multiline
        testID="event-editor-lineup"
      />
    </>
  );
}

function StateField({ options, draft: d, set, problem }: StepProps) {
  const w = copy.place;
  const [open, setOpen] = useState(false);
  const chosen = options.states.find((s) => s.key === d.stateSlug);
  return (
    <View className="gap-1">
      <Card flush className="px-4">
        <ListItem
          title={w.state}
          subtitle={chosen?.label ?? w.choose}
          onPress={() => setOpen(true)}
          last
          testID="event-editor-state"
        />
      </Card>
      <Problem message={problem('venue.stateSlug')} />
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={w.state}
        testID="event-editor-states">
        <ScrollView className="max-h-sheet-list">
          {options.states.map((s) => (
            <ListItem
              key={s.key}
              title={s.label}
              onPress={() => {
                set({ stateSlug: s.key });
                setOpen(false);
              }}
              testID={`event-editor-state-${s.key}`}
            />
          ))}
        </ScrollView>
      </Sheet>
    </View>
  );
}

function PlaceStep(props: StepProps) {
  const { event: e, draft: d, set, problem } = props;
  const w = copy.place;
  return (
    <>
      <Title>{w.title}</Title>
      <DateTimeField
        label={w.starts}
        value={d.startsAt}
        onChange={(startsAt) => set({ startsAt })}
        error={problem('startsAt')}
        testID="event-editor-starts"
      />
      <DateTimeField
        label={w.ends}
        value={d.endsAt}
        near={d.startsAt}
        opensAt="22:00"
        onChange={(endsAt) => set({ endsAt })}
        error={problem('endsAt')}
        testID="event-editor-ends"
      />
      {e.kind === 'in_person' ? (
        <>
          <DateTimeField
            label={w.doors}
            value={d.doorsAt}
            near={d.startsAt}
            opensAt="17:00"
            onChange={(doorsAt) => set({ doorsAt })}
            clearable
            error={problem('doorsAt')}
            testID="event-editor-doors"
          />
          <Input
            label={w.venue}
            value={d.venueName}
            onChangeText={(venueName) => set({ venueName })}
            maxLength={100}
            error={problem('venue.name')}
            testID="event-editor-venue"
          />
          <Input
            label={w.address}
            value={d.address}
            onChangeText={(address) => set({ address })}
            maxLength={200}
            error={problem('venue.address')}
            testID="event-editor-address"
          />
          <Input
            label={w.landmark}
            value={d.landmark}
            onChangeText={(landmark) => set({ landmark })}
            maxLength={120}
            testID="event-editor-landmark"
          />
          <Input
            label={w.city}
            value={d.city}
            onChangeText={(city) => set({ city })}
            maxLength={60}
            error={problem('venue.city')}
            testID="event-editor-city"
          />
          <StateField {...props} />
        </>
      ) : (
        <>
          <Input
            label={w.platform}
            value={d.platform}
            onChangeText={(platform) => set({ platform })}
            placeholder={w.platformPlaceholder}
            maxLength={40}
            error={problem('online.platform')}
            testID="event-editor-platform"
          />
          <Input
            label={w.link}
            kind="url"
            value={d.joinUrl}
            onChangeText={(joinUrl) => set({ joinUrl })}
            placeholder="https://"
            helper={props.options.onlineRule}
            error={problem('online.joinUrl')}
            testID="event-editor-link"
          />
        </>
      )}
      <Input
        label={w.capacity}
        kind="number"
        value={d.capacity}
        onChangeText={(capacity) => set({ capacity })}
        error={problem('capacity')}
        testID="event-editor-capacity"
      />
    </>
  );
}

function TicketForm({
  ticket: t,
  index,
  draft: d,
  change,
  problem,
}: {
  ticket: TicketDraft;
  index: number;
  draft: EventDraft;
  change: (patch: Partial<TicketDraft>) => void;
  problem: StepProps['problem'];
}) {
  const w = copy.tickets;
  const wrong = (field: string) => problem(`ticketTypes.${index}.${field}`);
  return (
    <View className="gap-4">
      <Input
        label={w.name}
        value={t.name}
        onChangeText={(name) => change({ name })}
        placeholder={w.namePlaceholder}
        maxLength={40}
        error={wrong('name')}
        testID="ticket-form-name"
      />
      <Switch
        label={w.free}
        value={t.free}
        onChange={(free) => change({ free })}
        testID="ticket-form-free"
      />
      {t.free ? null : (
        <Input
          label={w.price}
          kind="amount"
          prefix="₦"
          value={t.price}
          onChangeText={(price) => change({ price })}
          error={wrong('price')}
          testID="ticket-form-price"
        />
      )}
      <Input
        label={w.quantity}
        kind="number"
        value={t.quantity}
        onChangeText={(quantity) => change({ quantity })}
        error={wrong('quantity')}
        testID="ticket-form-quantity"
      />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Input
            label={w.table}
            kind="number"
            value={t.seats}
            onChangeText={(seats) => change({ seats })}
            testID="ticket-form-seats"
          />
        </View>
        <View className="flex-1">
          <Input
            label={w.perOrder}
            kind="number"
            value={t.perOrder}
            onChangeText={(perOrder) => change({ perOrder })}
            testID="ticket-form-per-order"
          />
        </View>
      </View>
      <Text className="text-caption text-text-muted">{w.tableHelper}</Text>
      <Input
        label={w.about}
        value={t.description}
        onChangeText={(description) => change({ description })}
        maxLength={200}
        testID="ticket-form-about"
      />
      <Input
        label={w.perks}
        value={t.perks}
        onChangeText={(perks) => change({ perks })}
        helper={w.perksHelper}
        multiline
        testID="ticket-form-perks"
      />
      {t.free ? null : (
        <Switch
          label={w.early}
          value={t.early}
          onChange={(early) => change({ early })}
          testID="ticket-form-early"
        />
      )}
      {t.early && !t.free ? (
        <View className="gap-4">
          <Input
            label={w.earlyPrice}
            kind="amount"
            prefix="₦"
            value={t.earlyPrice}
            onChangeText={(earlyPrice) => change({ earlyPrice })}
            error={wrong('earlyBird')}
            testID="ticket-form-early-price"
          />
          <DateTimeField
            label={w.earlyUntil}
            value={t.earlyUntil}
            onChange={(earlyUntil) => change({ earlyUntil })}
            clearable
            testID="ticket-form-early-until"
          />
          <Input
            label={w.earlyFirst}
            kind="number"
            value={t.earlyFirst}
            onChangeText={(earlyFirst) => change({ earlyFirst })}
            testID="ticket-form-early-first"
          />
        </View>
      ) : null}
      <Switch
        label={w.window}
        value={t.window}
        onChange={(window) => change({ window })}
        testID="ticket-form-window"
      />
      {t.window ? (
        <View className="gap-4">
          <DateTimeField
            label={w.from}
            value={t.salesStartAt}
            opensAt="09:00"
            onChange={(salesStartAt) => change({ salesStartAt })}
            clearable
            error={wrong('salesStartAt')}
            testID="ticket-form-from"
          />
          <DateTimeField
            label={w.to}
            value={t.salesEndAt}
            near={d.startsAt}
            onChange={(salesEndAt) => change({ salesEndAt })}
            clearable
            error={wrong('salesEndAt')}
            testID="ticket-form-to"
          />
        </View>
      ) : null}
    </View>
  );
}

function TicketsStep(props: StepProps) {
  const { options, draft: d, set, problem } = props;
  const w = copy.tickets;
  // The first ticket opens by itself; the others when chosen.
  const [open, setOpen] = useState<string | null>(() =>
    d.tickets.length === 1 && !d.tickets[0]!.name ? d.tickets[0]!.key : null,
  );
  const change = (key: string, patch: Partial<TicketDraft>) =>
    set({ tickets: d.tickets.map((t) => (t.key === key ? { ...t, ...patch } : t)) });
  return (
    <>
      <Title>{w.title}</Title>
      <Notice
        title={options.feeLabel}
        body={options.freeFeeLabel}
        icon="pricetag-outline"
        testID="event-editor-fee"
      />
      {d.tickets.map((t, i) => {
        const own = `ticketTypes.${i}.`;
        const wrong = props.event.missing.some((m) => m.field.startsWith(own))
          ? problem(props.event.missing.find((m) => m.field.startsWith(own))!.field)
          : undefined;
        const name = t.name || w.unnamed;
        return (
          <Card key={t.key} className="gap-4" testID={`event-editor-ticket-${i}`}>
            <View className="flex-row items-center gap-2">
              <View className="flex-1 gap-0.5">
                <Text variant="label" className="text-text">
                  {name}
                </Text>
                {open === t.key ? null : (
                  <Text className="text-body-sm text-text-muted">
                    {[
                      t.free ? w.free : t.price ? `₦${t.price}` : null,
                      t.quantity ? w.count(t.quantity) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                )}
              </View>
              <IconButton
                icon={open === t.key ? 'chevron-up' : 'create-outline'}
                accessibilityLabel={open === t.key ? w.done : w.edit(name)}
                onPress={() => setOpen(open === t.key ? null : t.key)}
                testID={`event-editor-ticket-${i}-edit`}
              />
              <IconButton
                icon="trash-outline"
                accessibilityLabel={`${copy.remove} ${name}`}
                onPress={() => set({ tickets: d.tickets.filter((x) => x.key !== t.key) })}
                testID={`event-editor-ticket-${i}-remove`}
              />
            </View>
            {open === t.key ? (
              <TicketForm
                ticket={t}
                index={i}
                draft={d}
                change={(patch) => change(t.key, patch)}
                problem={problem}
              />
            ) : (
              <Problem message={wrong} testID={`event-editor-ticket-${i}-error`} />
            )}
          </Card>
        );
      })}
      <Problem message={problem('ticketTypes')} testID="event-editor-tickets-error" />
      {d.tickets.length < options.limits.ticketTypes ? (
        <Button
          label={w.add}
          variant="secondary"
          onPress={() => {
            const t = newTicket(options.limits.perOrder);
            set({ tickets: [...d.tickets, t] });
            setOpen(t.key);
          }}
          testID="event-editor-ticket-add"
        />
      ) : null}
    </>
  );
}

function PoliciesStep({ options, draft: d, set, problem }: StepProps) {
  const w = copy.policies;
  return (
    <>
      <Title>{w.title}</Title>
      <View accessibilityRole="radiogroup" className="gap-3">
        {options.refundPolicies.map((p) => (
          <RadioCard
            key={p.key}
            title={p.label}
            body={p.description}
            selected={d.refundPolicy === p.key}
            onPress={() => set({ refundPolicy: p.key })}
            testID={`event-editor-policy-${p.key}`}
          />
        ))}
        <Problem message={problem('refundPolicy')} testID="event-editor-policy-error" />
      </View>
      {options.transfersAvailable ? (
        <View className="gap-1">
          <Switch
            label={w.transfers}
            value={d.transfersAllowed}
            onChange={(transfersAllowed) => set({ transfersAllowed })}
            testID="event-editor-transfers"
          />
          <Text className="text-body-sm text-text-muted">
            {options.transferRule ?? w.noSelling}
          </Text>
        </View>
      ) : null}
    </>
  );
}

function QuestionsStep({ options, draft: d, set, problem }: StepProps) {
  const w = copy.questions;
  const change = (key: string, patch: Partial<QuestionDraft>) =>
    set({ questions: d.questions.map((q) => (q.key === key ? { ...q, ...patch } : q)) });
  return (
    <>
      <Title>{w.title}</Title>
      <View>
        <Switch
          label={w.names}
          value={d.names}
          onChange={(names) => set({ names })}
          testID="event-editor-names"
        />
        <Switch
          label={w.age}
          value={d.adults}
          onChange={(adults) => set({ adults })}
          testID="event-editor-adults"
        />
      </View>
      <Section title={w.questions}>
        <Text className="text-body-sm text-text-muted">{options.questionRule}</Text>
        {d.questions.map((q, i) => (
          <Card key={q.key} className="gap-4" testID={`event-editor-question-${i}`}>
            <View className="flex-row items-start gap-2">
              <View className="flex-1">
                <Input
                  label={w.question}
                  value={q.label}
                  onChangeText={(label) => change(q.key, { label })}
                  maxLength={120}
                  error={problem(`questions.${i}.label`)}
                  testID={`event-editor-question-${i}-label`}
                />
              </View>
              <IconButton
                icon="trash-outline"
                accessibilityLabel={`${copy.remove} ${q.label || w.question}`}
                onPress={() => set({ questions: d.questions.filter((x) => x.key !== q.key) })}
                testID={`event-editor-question-${i}-remove`}
              />
            </View>
            <SegmentedControl<'text' | 'choice'>
              options={[
                { value: 'text', label: w.text },
                { value: 'choice', label: w.choice },
              ]}
              value={q.kind}
              onChange={(kind) => change(q.key, { kind })}
              accessibilityLabel={w.answers}
              testID={`event-editor-question-${i}-kind`}
            />
            {q.kind === 'choice' ? (
              <Input
                label={w.options}
                value={q.options}
                onChangeText={(text) => change(q.key, { options: text })}
                helper={w.optionsHelper}
                error={problem(`questions.${i}.options`)}
                multiline
                testID={`event-editor-question-${i}-options`}
              />
            ) : null}
            <Switch
              label={w.required}
              value={q.required}
              onChange={(required) => change(q.key, { required })}
              testID={`event-editor-question-${i}-required`}
            />
          </Card>
        ))}
        {d.questions.length < options.limits.questions ? (
          <Button
            label={w.add}
            variant="secondary"
            onPress={() => set({ questions: [...d.questions, newQuestion()] })}
            testID="event-editor-question-add"
          />
        ) : null}
      </Section>
    </>
  );
}

/** Everything the server has now: what's still missing, what guests will see, and why review. */
function CheckStep({
  event: e,
  options,
  ticked,
  onTick,
  goTo,
}: StepProps & { ticked: boolean; onTick: (on: boolean) => void; goTo: (step: number) => void }) {
  const w = copy.check;
  const i = e.input;
  const edit = (step: number, label: string, children: ReactNode) => (
    <EditRow
      label={label}
      editLabel={`${w.edit} ${label}`}
      onEdit={() => goTo(step)}
      testID={`event-check-${step}`}>
      {children}
    </EditRow>
  );
  const line = (text: string, key?: string) => (
    <Text key={key ?? text} className="text-body-sm text-text">
      {text}
    </Text>
  );
  return (
    <>
      <Title>{w.title}</Title>
      {e.missing.length ? (
        <Card flush className="px-4" testID="event-missing">
          {e.missing.map((m, n) => (
            <ListItem
              key={`${m.field}-${n}`}
              icon="alert-circle-outline"
              title={m.message}
              subtitle={ownerCopy.steps[STEP_OF[m.step] - 1]}
              onPress={() => goTo(STEP_OF[m.step])}
              last={n === e.missing.length - 1}
              testID={`event-missing-${m.field}`}
            />
          ))}
        </Card>
      ) : null}
      <Card className="gap-4" testID="event-check">
        {edit(2, ownerCopy.steps[1]!, line(i.title || ownerCopy.list.untitled))}
        {edit(
          3,
          w.when,
          <>
            {i.startsAt ? line(dateTimeLabel(i.startsAt)) : null}
            {line(
              (i.venue
                ? [i.venue.name, i.venue.address, i.venue.city].filter(Boolean).join(', ')
                : i.online?.platform) ?? '',
              'place',
            )}
          </>,
        )}
        {edit(
          4,
          w.tickets,
          // The guest's own view when the server could make one: its prices, in its words.
          e.preview
            ? e.preview.ticketTypes.map((t) => line(`${t.name}: ${t.priceLabel}`, t.id))
            : i.ticketTypes.map((t, n) => line(t.name || copy.tickets.unnamed, t.id ?? String(n))),
        )}
        {edit(
          5,
          w.policies,
          line(options.refundPolicies.find((p) => p.key === i.refundPolicy)?.label ?? ''),
        )}
        {edit(
          6,
          w.questions,
          i.questions.length
            ? i.questions.map((q, n) => line(q.label, q.id ?? String(n)))
            : line(w.noQuestions),
        )}
      </Card>
      {e.can.promoCodes ? (
        <Card flush className="px-4">
          <ListItem
            icon="pricetags-outline"
            title={w.promo}
            subtitle={w.promoBody}
            onPress={() =>
              router.push({ pathname: '/seller/events/[id]/promo-codes', params: { id: e.id } })
            }
            last
            testID="event-check-promo"
          />
        </Card>
      ) : null}
      {e.paidBlock ? <Notice body={e.paidBlock.message} testID="event-paid-block" /> : null}
      <Notice
        title={e.review.needed ? w.review : undefined}
        body={e.review.needed ? e.review.reasons.join(' ') : w.noReview}
        icon="shield-checkmark-outline"
        testID="event-review-rule"
      />
      {!e.missing.length && e.documents.length ? (
        <DocumentsTick
          documents={e.documents}
          label={w.terms}
          ticked={ticked}
          onTick={onTick}
          testID="organiser-terms"
        />
      ) : null}
    </>
  );
}

function Editor({ event: e, options }: { event: MyEvent; options: EventOptions }) {
  const [step, setStep] = useState(2);
  const [draft, setDraft] = useState(() => {
    const d = draftOf(e);
    // Every event needs a ticket: the first one is there to fill in, not behind a button.
    return d.tickets.length ? d : { ...d, tickets: [newTicket(options.limits.perOrder)] };
  });
  /** Steps left at least once: their problems show from then on, not while first typing. */
  const [seen, setSeen] = useState<number[]>(() => (e.reviewNote ? [2, 3, 4, 5, 6] : []));
  const versions = e.documents.map((d) => `${d.id}:${d.version}`).join();
  const [ticked, setTicked] = useState<string | null>(null);
  const update = useUpdateEvent(e.id);
  const submit = useSubmitEvent(e.id);
  const failure = update.error ?? submit.error;
  const accepted = !e.documents.length || ticked === versions;

  async function save() {
    const saved = await update.mutateAsync({
      expectedVersion: versionOf(e),
      input: inputOf(draft, e.kind === 'online'),
    });
    setDraft((d) => withIds(d, saved));
    return saved;
  }
  /** Every step change saves first. Forward, a step with problems stays and shows them. */
  async function move(to: number) {
    try {
      submit.reset();
      if (step !== LAST) {
        const saved = await save();
        setSeen((s) => [...s, step]);
        const wrong = saved.missing.find((m) => STEP_OF[m.step] === step);
        if (to > step && wrong) {
          // The field it belongs to can be off the screen.
          toast.show(wrong.message, 'error');
          return;
        }
      }
      setStep(to);
    } catch {
      // The server's message shows under the form.
    }
  }
  async function leave() {
    try {
      if (step !== LAST) await save();
      toast.show(copy.saved, 'success');
      router.dismissTo('/seller/events');
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
  }
  const send = () =>
    submit.mutate(
      {
        expectedVersion: versionOf(e),
        acceptances: e.documents.map((d) => ({ documentId: d.id, version: d.version })),
      },
      {
        onSuccess: (sent) => {
          track('event_sent', { eventId: e.id });
          toast.show(sent.state === 'in_review' ? copy.check.sent : copy.check.live, 'success');
          router.dismissTo({ pathname: '/seller/events/[id]', params: { id: e.id } });
        },
      },
    );

  const props: StepProps = {
    event: e,
    options,
    draft,
    set: (patch) => setDraft((d) => ({ ...d, ...patch })),
    problem: (field) =>
      seen.includes(step) ? e.missing.find((m) => m.field === field)?.message : undefined,
  };

  return (
    <Screen
      scroll
      key={step}
      padded={false}
      edges={['top', 'bottom']}
      testID="event-editor"
      footer={
        <View className="gap-2">
          <Button
            label={
              step === LAST
                ? e.review.needed
                  ? copy.check.send
                  : copy.check.publish
                : copy.continue
            }
            fullWidth
            loading={update.isPending || submit.isPending}
            disabled={step === LAST && (!e.can.submit || !accepted)}
            onPress={() => (step === LAST ? send() : void move(step + 1))}
            testID="event-editor-next"
          />
          {step > 2 ? (
            <Button
              label={copy.back}
              variant="ghost"
              fullWidth
              disabled={update.isPending || submit.isPending}
              onPress={() => void move(step - 1)}
              testID="event-editor-back"
            />
          ) : null}
        </View>
      }>
      <View className="flex-row items-center gap-3 px-5 py-2">
        <StepProgress
          step={step}
          total={LAST}
          label={ownerCopy.steps[step - 1]}
          className="flex-1"
          labelTestID="event-editor-step"
        />
        <Button
          label={copy.later}
          variant="ghost"
          size="sm"
          onPress={() => void leave()}
          testID="event-editor-later"
        />
      </View>
      <View className="gap-6 px-5 py-4">
        {e.reviewNote ? (
          <Notice
            icon="chatbox-ellipses-outline"
            title={copy.note}
            body={e.reviewNote}
            testID="event-editor-note"
          />
        ) : null}
        {step === 2 ? <DetailsStep {...props} /> : null}
        {step === 3 ? <PlaceStep {...props} /> : null}
        {step === 4 ? <TicketsStep {...props} /> : null}
        {step === 5 ? <PoliciesStep {...props} /> : null}
        {step === 6 ? <QuestionsStep {...props} /> : null}
        {step === LAST ? (
          <CheckStep
            {...props}
            ticked={ticked === versions}
            onTick={(on) => setTicked(on ? versions : null)}
            goTo={(to) => void move(to)}
          />
        ) : null}
        {failure ? (
          <Notice
            icon="alert-circle-outline"
            body={errorMessage(failure)}
            testID="event-editor-error"
          />
        ) : null}
      </View>
    </Screen>
  );
}

/** /seller/events/[id]/edit (R15): details → time and place → tickets → refunds → guests → check. */
export function EventEditorScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const event = useMyEvent(id);
  const options = useEventOptions();
  if (event.data?.can.edit && options.data) {
    return <Editor event={event.data} options={options.data} />;
  }
  return (
    <Screen padded={false} testID="event-editor">
      <ScreenHeader title={copy.title} fallback="/seller/events" testID="event-editor-header" />
      <View className="px-5">
        <Loaded<unknown> query={event.data ? options : event} testID="event-editor">
          {() => (
            <View className="py-5">
              <Notice body={event.data?.stateLine ?? ''} testID="event-editor-closed" />
            </View>
          )}
        </Loaded>
      </View>
    </Screen>
  );
}
