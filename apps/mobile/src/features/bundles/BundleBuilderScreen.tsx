import Ionicons from '@expo/vector-icons/Ionicons';
import type { BundleUpdate, OwnBundle } from '@nexa/api-contract';
import { formatKobo, koboToNairaInput, parseNairaToKobo } from '@nexa/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { Pressable, View } from 'react-native';

import { useRule } from '@/features/guidance/use-explainers';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  Screen,
  Skeleton,
  StepProgress,
  SuccessMark,
  Text,
} from '@/components';
import { ExplainerSheet } from '@/features/guidance/ExplainerSheet';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';

import { BundleCover } from './BundleCover';
import { copy } from './copy';
import {
  useBundleAction,
  useBundleCandidates,
  useCreateBundle,
  useOwnBundle,
  useUpdateBundle,
} from './use-bundles';

const STEPS = ['items', 'price', 'cover', 'publish'] as const;
type Step = (typeof STEPS)[number];
const SAVE_DELAY_MS = 800;

/**
 * /seller/bundles/new (R1): choose the products first. The draft is made on the server only at
 * Next, so looking and leaving never piles up "Untitled bundle".
 */
export function NewBundleScreen() {
  const online = useOnline();
  const create = useCreateBundle();
  const [productIds, setProductIds] = useState<string[]>([]);
  const next = () =>
    create.mutate(
      { productIds },
      {
        onSuccess: (b) =>
          router.replace({ pathname: '/seller/bundles/[id]', params: { id: b.id } } as never),
      },
    );
  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        <View className="gap-2">
          {create.isError ? (
            <Text className="text-body-sm text-error" testID="bundle-new-error">
              {errorMessage(create.error)}
            </Text>
          ) : null}
          <Button
            label={copy.builder.next}
            onPress={next}
            loading={create.isPending}
            disabled={productIds.length < 2 || create.isPending || !online}
            fullWidth
            testID="bundle-next"
          />
        </View>
      }
      testID="bundle-new">
      <ItemHeader
        title={copy.list.new}
        subtitle={online ? undefined : copy.builder.offline}
        testID="bundle-new-header"
      />
      <View className="gap-5 px-5 py-4">
        <StepProgress
          step={1}
          total={STEPS.length}
          label={copy.builder.steps[0]}
          testID="bundle-steps"
        />
        <ItemsStep selected={productIds} onChange={setProductIds} />
      </View>
    </Screen>
  );
}

/**
 * /seller/bundles/[id] (R1): the builder. Items → price and details → cover → publish.
 * Every change autosaves; worth, savings and what the seller receives are the server's answer.
 */
export function BundleBuilderScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const bundle = useOwnBundle(id);
  if (bundle.isPending) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="bundle-builder-loading">
        <ItemHeader title={copy.list.title} />
        <View className="gap-3 px-5 py-4">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </View>
      </Screen>
    );
  }
  if (!bundle.data) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="bundle-builder-error">
        <ItemHeader title={copy.list.title} />
        <ErrorState
          error={bundle.error}
          message={errorMessage(bundle.error)}
          onRetry={() => void bundle.refetch()}
        />
      </Screen>
    );
  }
  return <Builder key={bundle.data.id} bundle={bundle.data} />;
}

type Draft = { productIds: string[]; title: string; description: string; priceText: string };

const draftOf = (b: OwnBundle): Draft => ({
  productIds: b.items.map((i) => i.productId),
  title: b.title,
  description: b.description ?? '',
  priceText: b.price ? koboToNairaInput(b.price.amountKobo) : '',
});

/** What changed and is valid enough to send (half-typed values wait on the phone). */
function patchOf(d: Draft, b: OwnBundle): BundleUpdate {
  const patch: BundleUpdate = {};
  const ids = b.items.map((i) => i.productId);
  if (JSON.stringify(d.productIds) !== JSON.stringify(ids)) patch.productIds = d.productIds;
  if (d.title.trim() !== b.title) patch.title = d.title.trim();
  if (d.description.trim() !== (b.description ?? '')) {
    patch.description = d.description.trim() || null;
  }
  const kobo = parseNairaToKobo(d.priceText);
  if (kobo !== null && kobo !== b.price?.amountKobo) {
    patch.price = { amountKobo: kobo, currency: 'NGN' };
  }
  return patch;
}

function Builder({ bundle }: { bundle: OwnBundle }) {
  const online = useOnline();
  const [step, setStep] = useState<Step>(bundle.items.length >= 2 ? 'price' : 'items');
  const [draft, setDraft] = useState<Draft>(() => draftOf(bundle));
  const [published, setPublished] = useState(false);
  const save = useUpdateBundle(bundle.id);
  const action = useBundleAction(bundle.id);
  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  // Autosave a moment after the last change.
  const debounced = useDebouncedValue(draft, SAVE_DELAY_MS);
  const send = useEffectEvent((d: Draft) => {
    const patch = patchOf(d, bundle);
    if (Object.keys(patch).length && online && !save.isPending) save.mutate(patch);
  });
  useEffect(() => send(debounced), [debounced]);

  const index = STEPS.indexOf(step);
  const status = !online
    ? copy.builder.offline
    : save.isPending
      ? copy.builder.saving
      : save.isError
        ? errorMessage(save.error)
        : bundle.updatedAt
          ? copy.builder.saved
          : '';
  const canNext =
    step === 'items'
      ? draft.productIds.length >= 2
      : step === 'price'
        ? !!draft.title.trim() && parseNairaToKobo(draft.priceText) !== null
        : true;

  function publish() {
    action.mutate(bundle.state === 'live' ? 'unpublish' : 'publish', {
      onSuccess: (b) => {
        if (b?.state === 'live') setPublished(true);
      },
    });
  }

  const footer = published ? (
    <Button
      label={copy.builder.viewPage}
      onPress={() => bundle.url && router.replace(bundle.url as never)}
      fullWidth
      testID="bundle-view-page"
    />
  ) : step === 'publish' ? (
    <Button
      label={
        bundle.state === 'live'
          ? copy.builder.unpublish
          : bundle.state === 'unpublished'
            ? copy.builder.republish
            : copy.builder.publish
      }
      variant={bundle.state === 'live' ? 'secondary' : 'primary'}
      onPress={publish}
      loading={action.isPending}
      disabled={action.isPending || save.isPending || !online}
      fullWidth
      testID="bundle-publish"
    />
  ) : (
    <Button
      label={copy.builder.next}
      onPress={() => setStep(STEPS[index + 1]!)}
      disabled={!canNext}
      fullWidth
      testID="bundle-next"
    />
  );

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll footer={footer} testID="bundle-builder">
      <ItemHeader
        title={draft.title.trim() || copy.list.untitled}
        subtitle={status}
        testID="bundle-builder-header"
      />
      <View className="gap-5 px-5 py-4">
        {published ? (
          <View className="items-center gap-3 py-8" testID="bundle-published">
            <SuccessMark />
            <Text variant="heading" className="text-center text-text">
              {copy.builder.published}
            </Text>
          </View>
        ) : (
          <>
            <View className="flex-row items-center gap-3">
              {index > 0 ? (
                <Button
                  label={copy.builder.back}
                  variant="ghost"
                  size="sm"
                  onPress={() => setStep(STEPS[index - 1]!)}
                  testID="bundle-back"
                />
              ) : null}
              <StepProgress
                step={index + 1}
                total={STEPS.length}
                label={copy.builder.steps[index]}
                className="flex-1"
                testID="bundle-steps"
              />
            </View>
            {step === 'items' ? (
              <ItemsStep
                selected={draft.productIds}
                onChange={(productIds) => update({ productIds })}
              />
            ) : step === 'price' ? (
              <PriceStep draft={draft} update={update} bundle={bundle} />
            ) : step === 'cover' ? (
              <CoverStep bundle={bundle} />
            ) : (
              <PublishStep bundle={bundle} error={action.error} />
            )}
          </>
        )}
      </View>
    </Screen>
  );
}

function ItemsStep({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const { colors } = useTheme();
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim(), 300);
  const list = useBundleCandidates(q);
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  return (
    <View className="gap-3" testID="bundle-step-items">
      <Text className="text-body text-text-muted">{copy.builder.itemsTitle}</Text>
      <Input
        label={copy.builder.search}
        value={search}
        onChangeText={setSearch}
        placeholder={copy.builder.searchPlaceholder}
        clearable
        testID="bundle-search"
      />
      <Text variant="overline" className="text-text-muted" testID="bundle-selected-count">
        {copy.builder.selected(selected.length)}
      </Text>
      {list.isPending ? (
        <View className="gap-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </View>
      ) : list.isError && !rows.length ? (
        <ErrorState
          error={list.error}
          message={errorMessage(list.error)}
          onRetry={() => void list.refetch()}
        />
      ) : (
        rows.map((c) => {
          const checked = selected.includes(c.productId);
          return (
            <Pressable
              key={c.productId}
              onPress={() => (c.eligible || checked ? toggle(c.productId) : undefined)}
              disabled={!c.eligible && !checked}
              accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled: !c.eligible && !checked }}
              accessibilityLabel={c.title}
              className="min-h-12 flex-row items-center gap-3 border-b border-border py-2"
              testID={`bundle-candidate-${c.productId}`}>
              <Ionicons
                name={checked ? 'checkbox' : 'square-outline'}
                size={22}
                color={c.eligible || checked ? colors.text : colors.textMuted}
              />
              <View className="flex-1">
                <Text
                  className={
                    c.eligible
                      ? 'font-display text-sm text-text'
                      : 'font-display text-sm text-text-muted'
                  }
                  numberOfLines={2}>
                  {c.title}
                </Text>
                <Text className="text-caption text-text-muted">
                  {c.eligible
                    ? [c.typeName, c.price ? formatKobo(c.price.amountKobo) : null]
                        .filter(Boolean)
                        .join(' · ')
                    : (c.reason ?? copy.builder.notEligible)}
                </Text>
              </View>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

function PriceStep({
  draft,
  update,
  bundle,
}: {
  draft: Draft;
  update: (p: Partial<Draft>) => void;
  bundle: OwnBundle;
}) {
  const minPrice = useRule('min_price');
  const [explainer, setExplainer] = useState(false);
  const kobo = parseNairaToKobo(draft.priceText);
  return (
    <View className="gap-4" testID="bundle-step-price">
      <Input
        label={copy.builder.title}
        placeholder={copy.builder.titlePlaceholder}
        value={draft.title}
        onChangeText={(title) => update({ title })}
        maxLength={80}
        testID="bundle-title"
      />
      <Input
        label={copy.builder.description}
        placeholder={copy.builder.descriptionPlaceholder}
        value={draft.description}
        onChangeText={(description) => update({ description })}
        multiline
        maxLength={500}
        testID="bundle-description"
      />
      <Input
        label={copy.builder.price}
        prefix="₦"
        keyboardType="decimal-pad"
        value={draft.priceText}
        onChangeText={(priceText) => update({ priceText: priceText.replace(/[^\d.,]/g, '') })}
        error={draft.priceText && kobo === null ? 'Enter a price in naira, like 6000' : undefined}
        helper={minPrice}
        testID="bundle-price-input"
      />
      {/* Worth, savings and the fee: the server's answer to the last save. */}
      <Card className="gap-1" testID="bundle-server-figures">
        {bundle.worthLabel ? (
          <Text className="text-body text-text" testID="bundle-worth-label">
            {bundle.worthLabel}
          </Text>
        ) : null}
        {bundle.savingsLabel ? (
          <Text className="text-body text-text" testID="bundle-savings-label">
            {bundle.savingsLabel}
          </Text>
        ) : null}
        {bundle.youReceive ? (
          <Text className="text-body-sm text-text-muted" testID="bundle-receive">
            {copy.builder.receive(
              formatKobo(bundle.youReceive.youReceive.amountKobo),
              bundle.youReceive.label,
            )}
          </Text>
        ) : null}
        <Button
          label={copy.builder.learn}
          variant="ghost"
          size="sm"
          onPress={() => setExplainer(true)}
          testID="bundle-learn"
        />
      </Card>
      <ExplainerSheet
        id={explainer ? 'bundles' : null}
        onClose={() => setExplainer(false)}
        testID="bundle-explainer"
      />
    </View>
  );
}

function CoverStep({ bundle }: { bundle: OwnBundle }) {
  return (
    <View className="gap-3" testID="bundle-step-cover">
      <BundleCover cover={bundle.cover} testID="bundle-cover-preview" />
      <Text className="text-body-sm text-text-muted">
        {bundle.cover.mode === 'upload' ? copy.builder.coverUpload : copy.builder.coverCollage}
      </Text>
    </View>
  );
}

function PublishStep({ bundle, error }: { bundle: OwnBundle; error: unknown }) {
  return (
    <View className="gap-4" testID="bundle-step-publish">
      <Card className="gap-3">
        <View className="flex-row items-start gap-3">
          <View className="w-20">
            <BundleCover cover={bundle.cover} className="rounded-md" />
          </View>
          <View className="flex-1 gap-1">
            <Text className="font-display text-label text-text">
              {bundle.title || copy.list.untitled}
            </Text>
            <Text className="text-caption text-text-muted">
              {copy.list.items(bundle.items.length)}
              {bundle.price ? ` · ${formatKobo(bundle.price.amountKobo)}` : ''}
            </Text>
            <Badge
              label={copy.list.state[bundle.state]}
              variant={bundle.state === 'live' ? 'success' : 'neutral'}
              icon={bundle.state === 'live' ? 'checkmark-circle' : 'ellipse-outline'}
              className="self-start"
              testID="bundle-state"
            />
          </View>
        </View>
        {bundle.savingsLabel ? (
          <Text className="text-body-sm text-text">{bundle.savingsLabel}</Text>
        ) : null}
      </Card>
      {error ? (
        <Text className="text-body-sm text-error" testID="bundle-publish-error">
          {errorMessage(error)}
        </Text>
      ) : null}
    </View>
  );
}
