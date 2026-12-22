import type {
  CampaignFieldProblem,
  CampaignOptions,
  CampusRef,
  CampaignPlatform,
  CampaignUpdate,
  EarnerLevelKey,
  Money,
  MyCampaign,
} from '@nexa/api-contract';
import { formatKobo, koboToNairaInput, parseNairaToKobo } from '@nexa/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import {
  Button,
  Card,
  Chip,
  EmptyState,
  IconButton,
  Input,
  ListItem,
  PriceText,
  Screen,
  StepProgress,
  Text,
  Toggle,
} from '@/components';
import { shortDate } from '@/features/earnings/earnings-ui';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { isSeller } from '@/features/profile/is-seller';
import { track } from '@/lib/analytics';
import { errorMessage } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFeatureFlag } from '@/lib/flags';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

import { pickVideo } from './asset-upload';
import { CampusChoice } from './CampusChoice';
import { CampaignDocuments, Fact, Loaded, Notice, Platforms } from './campaign-ui';
import { ownerCopy } from './owner-copy';
import { useCampaignOptions } from './use-campaigns';
import {
  useAddAsset,
  useCampaignQuote,
  useMyCampaign,
  useRemoveAsset,
  useSubmitCampaign,
  useUpdateCampaign,
} from './use-my-campaigns';

const copy = ownerCopy.editor;
const LAST = ownerCopy.steps.length;
const DAY_MS = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();

/** Which step holds each field the server can complain about. */
const STEP_OF: Record<string, number> = {
  title: 2,
  description: 2,
  categorySlug: 2,
  'brief.dos': 2,
  assets: 3,
  platforms: 4,
  ratePerThousand: 5,
  fixedFee: 5,
  budget: 5,
  maxPerSubmission: 5,
  maxPerCreator: 5,
  startsAt: 6,
  endsAt: 6,
};

/** What is typed, as text. It becomes a request only when a step is saved. */
type Draft = {
  title: string;
  description: string;
  categorySlug: string;
  dos: string;
  donts: string;
  caption: string;
  hashtag: string;
  mention: string;
  example: string;
  platforms: CampaignPlatform[];
  rate: string;
  budget: string;
  perPost: string;
  perCreator: string;
  minimumViews: string;
  startsAt: string | null;
  endsAt: string | null;
  level: EarnerLevelKey | null;
  followers: string;
  campuses: CampusRef[];
  useTrackingLink: boolean;
};

const amount = (m: Money | null) => (m ? koboToNairaInput(m.amountKobo) : '');
const money = (text: string): Money | null => {
  const amountKobo = parseNairaToKobo(text);
  return amountKobo === null ? null : { amountKobo, currency: 'NGN' };
};
const whole = (text: string) =>
  /^\d+$/.test(text.replace(/,/g, '')) ? Number(text.replace(/,/g, '')) : null;
const listOf = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

function draftOf({ input: i }: MyCampaign): Draft {
  return {
    title: i.title,
    description: i.description,
    categorySlug: i.categorySlug,
    dos: i.brief.dos.join('\n'),
    donts: i.brief.donts.join('\n'),
    caption: i.brief.caption ?? '',
    hashtag: i.brief.hashtag ?? '',
    mention: i.brief.mention ?? '',
    example: i.examples[0]?.url ?? '',
    platforms: i.platforms,
    rate: amount(i.ratePerThousand ?? i.fixedFee),
    budget: amount(i.budget),
    perPost: amount(i.maxPerSubmission),
    perCreator: amount(i.maxPerCreator),
    minimumViews: i.minimumViews === null ? '' : String(i.minimumViews),
    startsAt: i.startsAt,
    endsAt: i.endsAt,
    level: i.eligibility.minimumLevel,
    followers:
      i.eligibility.minimumFollowers === null ? '' : String(i.eligibility.minimumFollowers),
    campuses: i.eligibility.campuses,
    useTrackingLink: i.useTrackingLink,
  };
}

function patchOf(d: Draft, fixed: boolean): Omit<CampaignUpdate, 'expectedVersion'> {
  return {
    title: d.title,
    description: d.description,
    ...(d.categorySlug ? { categorySlug: d.categorySlug } : {}),
    brief: {
      dos: listOf(d.dos),
      donts: listOf(d.donts),
      caption: d.caption.trim() || null,
      hashtag: d.hashtag.trim() || null,
      mention: d.mention.trim() || null,
    },
    examples: d.example.trim() ? [{ title: 'Example', url: d.example.trim() }] : [],
    platforms: d.platforms,
    ...(fixed
      ? { fixedFee: money(d.rate) }
      : {
          ratePerThousand: money(d.rate),
          maxPerSubmission: money(d.perPost),
          minimumViews: whole(d.minimumViews),
        }),
    budget: money(d.budget),
    maxPerCreator: money(d.perCreator),
    startsAt: d.startsAt,
    endsAt: d.endsAt,
    eligibility: {
      minimumLevel: d.level,
      minimumFollowers: whole(d.followers),
      campuses: d.campuses,
    },
    useTrackingLink: d.useTrackingLink,
  };
}

type StepProps = {
  campaign: MyCampaign;
  options: CampaignOptions;
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
  problem: (field: string) => string | undefined;
};

function Title({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="font-display text-title text-text">
      {children}
    </Text>
  );
}
function Label({ children }: { children: string }) {
  return (
    <Text variant="label" className="text-text">
      {children}
    </Text>
  );
}
function Chips({ children }: { children: ReactNode }) {
  return <View className="flex-row flex-wrap gap-2">{children}</View>;
}
function Problem({ message }: { message?: string }) {
  return message ? <Text className="text-body-sm text-error">{message}</Text> : null;
}

function BriefStep({ options, draft: d, set, problem }: StepProps) {
  const w = copy.brief;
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
        testID="editor-title"
      />
      <Input
        label={w.about}
        value={d.description}
        onChangeText={(description) => set({ description })}
        multiline
        maxLength={1_000}
        error={problem('description')}
        testID="editor-description"
      />
      <View className="gap-2">
        <Label>{w.category}</Label>
        <Chips>
          {options.categories.map((c) => (
            <Chip
              key={c.slug}
              label={c.name}
              selected={d.categorySlug === c.slug}
              onPress={() => set({ categorySlug: c.slug })}
              testID={`editor-category-${c.slug}`}
            />
          ))}
        </Chips>
        <Problem message={problem('categorySlug')} />
      </View>
      <Input
        label={w.dos}
        value={d.dos}
        onChangeText={(dos) => set({ dos })}
        helper={w.dosHelper}
        error={problem('brief.dos')}
        multiline
        testID="editor-dos"
      />
      <Input
        label={w.donts}
        value={d.donts}
        onChangeText={(donts) => set({ donts })}
        helper={w.dontsHelper}
        multiline
        testID="editor-donts"
      />
      <Input
        label={w.hashtag}
        value={d.hashtag}
        onChangeText={(hashtag) => set({ hashtag })}
        autoCapitalize="none"
        testID="editor-hashtag"
      />
      <Input
        label={w.mention}
        value={d.mention}
        onChangeText={(mention) => set({ mention })}
        autoCapitalize="none"
        testID="editor-mention"
      />
      <Input
        label={w.caption}
        value={d.caption}
        onChangeText={(caption) => set({ caption })}
        multiline
        maxLength={300}
        testID="editor-caption"
      />
      <Input
        label={w.example}
        value={d.example}
        onChangeText={(example) => set({ example })}
        kind="url"
        placeholder="https://"
        testID="editor-example"
      />
      <Notice
        title={w.blocked}
        body={`${options.blockedTopics.join(', ')}.`}
        testID="editor-blocked"
      />
    </>
  );
}

function AssetsStep({ campaign: c, problem }: StepProps) {
  const w = copy.assets;
  const add = useAddAsset(c.id);
  const remove = useRemoveAsset(c.id);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const failed = (e: unknown) => toast.show(errorMessage(e), 'error');
  const uploading = add.isPending && 'video' in add.variables;
  return (
    <>
      <Title>{w.title}</Title>
      <Text className="text-body text-text-muted">
        {c.input.type === 'clipping' ? w.clipping : w.ugc}
      </Text>
      {c.assets.length ? (
        <Card flush className="px-4">
          {c.assets.map((a, i) => (
            <ListItem
              key={a.id}
              icon={a.kind === 'video' ? 'videocam-outline' : 'link-outline'}
              title={a.title}
              subtitle={a.url ? undefined : w.uploading}
              right={
                <IconButton
                  icon="close"
                  accessibilityLabel={w.remove(a.title)}
                  disabled={remove.isPending}
                  onPress={() => remove.mutate(a.id, { onError: failed })}
                  className="-mr-3"
                  testID={`editor-asset-remove-${a.id}`}
                />
              }
              testID={`editor-asset-${a.id}`}
              last={i === c.assets.length - 1}
            />
          ))}
        </Card>
      ) : null}
      <Problem message={problem('assets')} />
      <View className="gap-2">
        <Button
          label={uploading ? w.uploading : w.addVideo}
          variant="secondary"
          fullWidth
          loading={uploading}
          disabled={add.isPending}
          onPress={() =>
            void pickVideo().then((video) => {
              if (video) add.mutate({ video }, { onError: failed });
            })
          }
          testID="editor-add-video"
        />
        <Text className="text-caption text-text-muted">{w.videoHelp}</Text>
      </View>
      <Card className="gap-4">
        <Input label={w.linkName} value={title} onChangeText={setTitle} testID="editor-link-name" />
        <Input
          label={w.link}
          value={url}
          onChangeText={setUrl}
          kind="url"
          placeholder="https://"
          testID="editor-link-url"
        />
        <Button
          label={w.addLink}
          variant="secondary"
          fullWidth
          disabled={!title.trim() || !url.trim() || add.isPending}
          loading={add.isPending && !uploading}
          onPress={() =>
            add.mutate(
              { link: { title: title.trim(), url: url.trim() } },
              {
                onSuccess: () => {
                  setTitle('');
                  setUrl('');
                },
                onError: failed,
              },
            )
          }
          testID="editor-add-link"
        />
      </Card>
    </>
  );
}

function PlatformsStep({ options, draft: d, set, problem }: StepProps) {
  return (
    <>
      <Title>{copy.platforms.title}</Title>
      <Text className="text-body text-text-muted">{copy.platforms.body}</Text>
      <Chips>
        {options.platforms.map((p) => {
          const on = d.platforms.includes(p.platform);
          return (
            <Chip
              key={p.platform}
              label={p.label}
              selected={on}
              accessibilityRole="checkbox"
              onPress={() =>
                set({
                  platforms: on
                    ? d.platforms.filter((x) => x !== p.platform)
                    : [...d.platforms, p.platform],
                })
              }
              testID={`editor-platform-${p.platform}`}
            />
          );
        })}
      </Chips>
      <Problem message={problem('platforms')} />
    </>
  );
}

function BudgetStep({ campaign: c, options: o, draft: d, set }: StepProps) {
  const w = copy.budget;
  const fixed = o.types.find((t) => t.type === c.input.type)?.pay === 'fixed';
  const typed = useDebouncedValue(JSON.stringify([d.rate, d.budget, d.perPost, d.perCreator]), 400);
  const [rate = '', budget = '', perPost = '', perCreator = ''] = JSON.parse(typed) as string[];
  const quote = useCampaignQuote({
    type: c.input.type,
    budget: money(budget),
    ratePerThousand: fixed ? null : money(rate),
    fixedFee: fixed ? money(rate) : null,
    maxPerSubmission: fixed ? null : money(perPost),
    maxPerCreator: money(perCreator),
  });
  const q = quote.data;
  // The server's problem with a field, once something is typed there.
  const error = (field: string, text: string) =>
    text ? q?.problems.find((p) => p.field === field)?.message : undefined;
  return (
    <>
      <Title>{w.title}</Title>
      <Input
        label={fixed ? w.fixed : w.rate}
        value={d.rate}
        onChangeText={(v) => set({ rate: v })}
        kind="amount"
        helper={
          fixed
            ? w.from(formatKobo(o.minimumFixedFee.amountKobo))
            : w.between(formatKobo(o.minimumRate.amountKobo), formatKobo(o.maximumRate.amountKobo))
        }
        error={error(fixed ? 'fixedFee' : 'ratePerThousand', rate)}
        testID="editor-rate"
      />
      <Input
        label={w.budget}
        value={d.budget}
        onChangeText={(v) => set({ budget: v })}
        kind="amount"
        helper={w.from(formatKobo(o.minimumBudget.amountKobo))}
        error={error('budget', budget)}
        testID="editor-budget"
      />
      {fixed ? null : (
        <>
          <Input
            label={w.perPost}
            value={d.perPost}
            onChangeText={(v) => set({ perPost: v })}
            kind="amount"
            error={error('maxPerSubmission', perPost)}
            testID="editor-per-post"
          />
          <Input
            label={w.minimum}
            value={d.minimumViews}
            onChangeText={(v) => set({ minimumViews: v })}
            kind="number"
            testID="editor-minimum-views"
          />
        </>
      )}
      <Input
        label={w.perCreator}
        value={d.perCreator}
        onChangeText={(v) => set({ perCreator: v })}
        kind="amount"
        error={error('maxPerCreator', perCreator)}
        testID="editor-per-creator"
      />
      {quote.isError ? (
        <Notice body={errorMessage(quote.error)} testID="editor-quote-error" />
      ) : (
        <Card className="gap-3" testID="editor-quote">
          <View className="flex-row items-center justify-between">
            <Text variant="overline" className="text-text-muted">
              {w.reach}
            </Text>
            <InfoButton
              explainer="campaign_payments"
              className="-mr-3 -mt-3"
              testID="editor-quote-info"
            />
          </View>
          {q ? (
            <>
              {[q.reachLabel, q.fullPayoutsLabel].filter(Boolean).map((line) => (
                <Text key={line} variant="label" className="text-text">
                  {line}
                </Text>
              ))}
              <View className="h-px bg-border" />
              <Quote quote={q} />
              <Text className="text-caption text-text-muted">{w.upfront}</Text>
            </>
          ) : (
            <Text className="text-body-sm text-text-muted">{w.checking}</Text>
          )}
        </Card>
      )}
    </>
  );
}

function Quote({ quote: q }: { quote: MyCampaign['quote'] }) {
  return (
    <View className="gap-2">
      <Fact
        label={ownerCopy.fund.budget}
        value={formatKobo(q.budget.amountKobo)}
        testID="quote-budget"
      />
      <Fact
        label={`${ownerCopy.detail.fee} (${q.feeLabel})`}
        value={formatKobo(q.fee.amountKobo)}
        testID="quote-fee"
      />
      <View className="flex-row items-end justify-between">
        <Text variant="label" className="text-text">
          {copy.budget.youPay}
        </Text>
        <PriceText amountKobo={q.total.amountKobo} size="lg" testID="quote-total" />
      </View>
    </View>
  );
}

const START_IN = [3, 7, 14];
const RUNS_FOR = [7, 14, 30, 60, 90];

function PeopleStep({ options: o, draft: d, set, problem }: StepProps) {
  const w = copy.people;
  // A tracking link leads to a store, so a brand without one has none.
  const seller = isSeller(useAuthStore((s) => s.user));
  const tracking = useFeatureFlag('vendorAnalytics') && seller;
  const students = useFeatureFlag('studentMarketplace');
  const [startIn, setStartIn] = useState<number | null>(d.startsAt ? null : 0);
  const [runs, setRuns] = useState<number | null>(null);
  const choose = (start: number | null, days: number | null) => {
    setStartIn(start);
    setRuns(days);
    set({
      ...(start === null ? {} : { startsAt: start ? inDays(start) : null }),
      ...(days === null ? {} : { endsAt: inDays((start ?? 0) + days) }),
    });
  };
  return (
    <>
      <Title>{w.title}</Title>
      <View className="gap-2">
        <Label>{w.start}</Label>
        <Chips>
          {[0, ...START_IN].map((n) => (
            <Chip
              key={n}
              label={n ? w.startIn(n) : w.startNow}
              selected={startIn === n}
              onPress={() => choose(n, runs)}
              testID={`editor-start-${n}`}
            />
          ))}
        </Chips>
        {d.startsAt ? (
          <Text className="text-body-sm text-text-muted">{w.startsOn(shortDate(d.startsAt))}</Text>
        ) : null}
      </View>
      <View className="gap-2">
        <Label>{w.runs}</Label>
        <Chips>
          {RUNS_FOR.filter((n) => n <= o.maximumDays).map((n) => (
            <Chip
              key={n}
              label={w.days(n)}
              selected={runs === n}
              onPress={() => choose(startIn, n)}
              testID={`editor-runs-${n}`}
            />
          ))}
        </Chips>
        {d.endsAt ? (
          <Text className="text-body-sm text-text-muted" testID="editor-ends">
            {w.endsOn(shortDate(d.endsAt))}
          </Text>
        ) : null}
        <Problem message={problem('endsAt')} />
      </View>
      {o.levels.length ? (
        <View className="gap-2">
          <Label>{w.level}</Label>
          <Chips>
            <Chip
              label={w.anyone}
              selected={d.level === null}
              onPress={() => set({ level: null })}
              testID="editor-level-any"
            />
            {o.levels.map((l) => (
              <Chip
                key={l.level}
                label={l.label}
                selected={d.level === l.level}
                onPress={() => set({ level: l.level })}
                testID={`editor-level-${l.level}`}
              />
            ))}
          </Chips>
        </View>
      ) : null}
      <Input
        label={w.followers}
        value={d.followers}
        onChangeText={(followers) => set({ followers })}
        kind="number"
        testID="editor-followers"
      />
      {students ? (
        <CampusChoice value={d.campuses} onChange={(campuses) => set({ campuses })} />
      ) : null}
      {tracking ? (
        <View className="min-h-12 flex-row items-center gap-3">
          <View className="flex-1">
            <Text className="text-body text-text">{w.link}</Text>
            <Text className="text-body-sm text-text-muted">{w.linkBody}</Text>
          </View>
          <Toggle
            value={d.useTrackingLink}
            onValueChange={(useTrackingLink) => set({ useTrackingLink })}
            accessibilityLabel={w.link}
            testID="editor-tracking"
          />
        </View>
      ) : null}
    </>
  );
}

function ReviewStep({
  campaign: c,
  options,
  ticked,
  onTick,
  goTo,
}: StepProps & { ticked: boolean; onTick: (on: boolean) => void; goTo: (step: number) => void }) {
  const w = copy.review;
  const i = c.input;
  const category = options.categories.find((x) => x.slug === i.categorySlug)?.name ?? '';
  return (
    <>
      <Title>{w.title}</Title>
      <Text className="text-body text-text-muted">{w.body}</Text>
      {c.missing.length ? (
        <View className="gap-2" testID="editor-missing">
          <Label>{w.fix}</Label>
          <Card flush className="px-4">
            {c.missing.map((m, n) => (
              <ListItem
                key={`${m.field}${m.message}`}
                icon="alert-circle-outline"
                title={m.message}
                onPress={() => goTo(STEP_OF[m.field] ?? 2)}
                accessibilityHint={w.fixOne}
                testID={`editor-missing-${m.field}`}
                last={n === c.missing.length - 1}
              />
            ))}
          </Card>
        </View>
      ) : null}
      <Card className="gap-3">
        <Text variant="subheading" className="text-text">
          {i.title}
        </Text>
        <Text className="text-body-sm text-text">{i.description}</Text>
        <Platforms platforms={i.platforms} names />
        <Fact label={c.typeLabel} value={category} />
        {i.endsAt ? (
          <Fact
            label={i.startsAt ? shortDate(i.startsAt) : copy.people.startNow}
            value={copy.people.endsOn(shortDate(i.endsAt))}
          />
        ) : null}
        <Button
          label={w.edit}
          variant="ghost"
          size="sm"
          onPress={() => goTo(2)}
          testID="editor-review-edit"
        />
      </Card>
      <Card className="gap-3" testID="editor-review-quote">
        {c.quote.reachLabel ? (
          <Text variant="label" className="text-text">
            {c.quote.reachLabel}
          </Text>
        ) : null}
        <Quote quote={c.quote} />
      </Card>
      {!c.missing.length && c.documents.length ? (
        <CampaignDocuments documents={c.documents} ticked={ticked} onTick={onTick} />
      ) : null}
    </>
  );
}

function Editor({ campaign: c, options }: { campaign: MyCampaign; options: CampaignOptions }) {
  const [step, setStep] = useState(2);
  const [draft, setDraft] = useState(() => draftOf(c));
  /** Steps left at least once: their problems show from then on, not while first typing. */
  const [seen, setSeen] = useState<number[]>(() => (c.reviewNote ? [2, 3, 4, 5, 6] : []));
  const versions = c.documents.map((d) => `${d.id}:${d.version}`).join();
  const [ticked, setTicked] = useState<string | null>(null);
  const update = useUpdateCampaign(c.id);
  const submit = useSubmitCampaign(c.id);
  const fixed = options.types.find((t) => t.type === c.input.type)?.pay === 'fixed';
  const failure = update.error ?? submit.error;

  /** The version the last answer gave, even if this render is one behind it. */
  const version = () =>
    queryClient.getQueryData<MyCampaign>(queryKeys.myCampaign(c.id))?.version ?? c.version;
  const save = () => update.mutateAsync({ ...patchOf(draft, fixed), expectedVersion: version() });
  /** Every step change saves first: nothing typed is lost by going back or leaving. */
  async function move(to: number) {
    try {
      submit.reset();
      if (step !== LAST) await save();
      setSeen((s) => [...s, step]);
      setStep(to);
    } catch {
      // The server's message shows under the form.
    }
  }
  async function leave() {
    try {
      if (step !== LAST) await save();
      toast.show(copy.saved, 'success');
      router.dismissTo('/seller/campaigns');
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    }
  }
  const send = () =>
    submit.mutate(
      {
        expectedVersion: version(),
        acceptances: c.documents.map((d) => ({ documentId: d.id, version: d.version })),
      },
      {
        onSuccess: () => {
          track('campaign_sent_for_review', { campaignId: c.id });
          toast.show(copy.review.sent, 'success');
          router.dismissTo({ pathname: '/seller/campaigns/[id]', params: { id: c.id } });
        },
      },
    );

  const problems: CampaignFieldProblem[] = c.missing;
  const props: StepProps = {
    campaign: c,
    options,
    draft,
    set: (patch) => setDraft((d) => ({ ...d, ...patch })),
    problem: (field) =>
      seen.includes(step) ? problems.find((p) => p.field === field)?.message : undefined,
  };
  const accepted = !c.documents.length || ticked === versions;

  return (
    <Screen
      scroll
      key={step}
      padded={false}
      edges={['top', 'bottom']}
      footer={
        <View className="gap-2">
          <Button
            label={step === LAST ? copy.review.next : copy.continue}
            fullWidth
            loading={update.isPending || submit.isPending}
            disabled={step === LAST && (c.missing.length > 0 || !accepted)}
            onPress={() => (step === LAST ? send() : void move(step + 1))}
            testID="editor-next"
          />
          {step > 2 ? (
            <Button
              label={copy.back}
              variant="ghost"
              fullWidth
              disabled={update.isPending}
              onPress={() => void move(step - 1)}
              testID="editor-back"
            />
          ) : null}
        </View>
      }
      testID="editor-screen">
      <View className="flex-row items-center gap-3 px-5 py-2">
        <StepProgress
          step={step}
          total={LAST}
          label={ownerCopy.steps[step - 1]}
          className="flex-1"
          labelTestID="editor-step"
        />
        <Button
          label={copy.later}
          variant="ghost"
          size="sm"
          onPress={() => void leave()}
          testID="editor-later"
        />
      </View>
      <View className="gap-6 px-5 py-4">
        {c.reviewNote ? (
          <Notice
            icon="chatbox-ellipses-outline"
            title={copy.note}
            body={c.reviewNote}
            testID="editor-note"
          />
        ) : null}
        {step === 2 ? <BriefStep {...props} /> : null}
        {step === 3 ? <AssetsStep {...props} /> : null}
        {step === 4 ? <PlatformsStep {...props} /> : null}
        {step === 5 ? <BudgetStep {...props} /> : null}
        {step === 6 ? <PeopleStep {...props} /> : null}
        {step === LAST ? (
          <ReviewStep
            {...props}
            ticked={ticked === versions}
            onTick={(on) => setTicked(on ? versions : null)}
            goTo={(to) => void move(to)}
          />
        ) : null}
        {failure ? (
          <Notice icon="alert-circle-outline" body={errorMessage(failure)} testID="editor-error" />
        ) : null}
      </View>
    </Screen>
  );
}

/** /seller/campaigns/[id]/edit (R14): brief → files → platforms → budget → dates → review. */
export function CampaignEditorScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('campaigns');
  const campaign = useMyCampaign(id);
  const options = useCampaignOptions();
  if (on && campaign.data?.can.edit && options.data) {
    return <Editor campaign={campaign.data} options={options.data} />;
  }
  return (
    <Screen padded={false} testID="editor-screen">
      <ItemHeader title={copy.title} />
      <View className="px-5">
        {!on ? (
          <EmptyState icon="megaphone-outline" title={ownerCopy.off} />
        ) : (
          <Loaded<unknown> query={campaign.data ? options : campaign} testID="editor">
            {() => (
              <View className="py-5">
                <Notice body={campaign.data?.stateLine ?? ''} testID="editor-closed" />
              </View>
            )}
          </Loaded>
        )}
      </View>
    </Screen>
  );
}
