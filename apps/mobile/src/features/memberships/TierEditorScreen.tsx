import { ApiError, type OwnTier } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useRule } from '@/features/guidance/use-explainers';
import {
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useFeePreview } from '@/features/products/use-fee-preview';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { formatKobo, koboToNairaInput, parseNairaToKobo } from '@/lib/money';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { useCreateTier, useMyTiers, useUpdateTier } from './use-tiers';

const BENEFITS_MAX = 8;

/** /seller/memberships/tier (R3): a new tier, or `?id=` to edit one. */
export function TierEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const tiers = useMyTiers();
  const tier = id ? tiers.data?.data.find((t) => t.id === id) : undefined;

  let body;
  if (id && tiers.isPending) {
    body = (
      <View className="gap-4 px-5 py-4" testID="tier-editor-loading">
        <Skeleton className="h-14 w-full rounded-lg" />
        <Skeleton className="h-14 w-full rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
      </View>
    );
  } else if (id && !tiers.data) {
    body = (
      <View className="px-5 py-4">
        <ErrorState
          error={tiers.error}
          message={errorMessage(tiers.error)}
          onRetry={() => void tiers.refetch()}
          retrying={tiers.isFetching}
          testID="tier-editor-error"
        />
      </View>
    );
  } else if (id && !tier) {
    body = (
      <View className="px-5 py-4">
        <EmptyState
          icon="search-outline"
          title={copy.editor.notFound}
          testID="tier-editor-missing"
        />
      </View>
    );
  } else {
    // Keyed so an edit starts from the server's latest values.
    return <TierForm key={tier ? `${tier.id}:${tier.version}` : 'new'} tier={tier} />;
  }
  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll testID="tier-editor">
      <ItemHeader
        title={id ? copy.editor.editTitle : copy.editor.newTitle}
        testID="tier-editor-header"
      />
      {body}
    </Screen>
  );
}

function TierForm({ tier }: { tier?: OwnTier }) {
  const priceHelp = useRule('membership_price');
  const create = useCreateTier();
  const update = useUpdateTier();
  const [name, setName] = useState(tier?.name ?? '');
  const [price, setPrice] = useState(tier ? koboToNairaInput(tier.price.amountKobo) : '');
  const [description, setDescription] = useState(tier?.description ?? '');
  const [benefits, setBenefits] = useState<string[]>(
    tier?.benefits.length ? [...tier.benefits] : [''],
  );
  const [errors, setErrors] = useState<{ name?: string; price?: string; form?: string }>({});
  const [impact, setImpact] = useState<string | null>(null);
  const priceKobo = parseNairaToKobo(price);
  const saving = create.isPending || update.isPending;
  const archived = tier?.state === 'archived';

  function onError(error: unknown) {
    if (error instanceof ApiError) {
      if (error.code === 'TIER_PRICE_CHANGE_CONFIRM') {
        setImpact(error.details?.impact?.message ?? error.message);
        return;
      }
      if (error.code === 'PRICE_BELOW_MINIMUM') {
        setErrors({ price: error.message });
        return;
      }
      if (error.code === 'VALIDATION_ERROR') {
        setErrors({ form: error.message });
        return;
      }
    }
    toast.show(isOfflineError(error) ? copy.tiers.offline : errorMessage(error), 'error');
  }

  function save(confirmPriceChange = false) {
    const next: typeof errors = {};
    if (!name.trim()) next.name = copy.editor.nameRequired;
    if (priceKobo === null) next.price = copy.editor.priceRequired;
    setErrors(next);
    if (next.name || next.price) return;
    const fields = {
      name: name.trim(),
      price: { amountKobo: priceKobo!, currency: 'NGN' as const },
      description: description.trim(),
      benefits: benefits.map((b) => b.trim()).filter(Boolean),
    };
    const done = (message: string) => {
      setImpact(null);
      toast.show(message, 'success');
      router.back();
    };
    if (tier) {
      update.mutate(
        {
          id: tier.id,
          body: {
            expectedVersion: tier.version,
            ...fields,
            ...(confirmPriceChange ? { confirmPriceChange: true } : {}),
          },
        },
        { onSuccess: () => done(copy.editor.saved), onError },
      );
    } else {
      create.mutate(fields, { onSuccess: () => done(copy.editor.created), onError });
    }
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        <Button
          label={tier ? copy.editor.save : copy.editor.create}
          onPress={() => save()}
          loading={saving}
          disabled={saving}
          fullWidth
          testID="tier-editor-save"
        />
      }
      testID="tier-editor">
      <ItemHeader
        title={tier ? copy.editor.editTitle : copy.editor.newTitle}
        testID="tier-editor-header"
      />
      <View className="gap-5 px-5 py-4">
        <Input
          label={copy.editor.name}
          placeholder={copy.editor.namePlaceholder}
          value={name}
          onChangeText={setName}
          maxLength={40}
          error={errors.name}
          testID="tier-editor-name"
        />
        <View className="gap-2">
          <Input
            label={copy.editor.price}
            kind="amount"
            prefix="₦"
            value={price}
            onChangeText={setPrice}
            helper={priceHelp}
            error={errors.price}
            disabled={archived}
            testID="tier-editor-price"
          />
          <TierFeeLine priceKobo={priceKobo} />
        </View>
        <Input
          label={copy.editor.description}
          value={description}
          onChangeText={setDescription}
          maxLength={500}
          multiline
          testID="tier-editor-description"
        />
        <View className="gap-3">
          <Text variant="label" className="text-text">
            {copy.editor.benefits}
          </Text>
          <Text className="text-body-sm text-text-muted">{copy.editor.benefitsHelp}</Text>
          {benefits.map((b, i) => (
            <View key={i} className="flex-row items-end gap-2">
              <Input
                label={copy.editor.benefit(i + 1)}
                value={b}
                onChangeText={(text) =>
                  setBenefits((list) => list.map((x, j) => (j === i ? text : x)))
                }
                maxLength={80}
                className="flex-1"
                testID={`tier-editor-benefit-${i}`}
              />
              <IconButton
                icon="close"
                accessibilityLabel={copy.editor.removeBenefit(i + 1)}
                onPress={() => setBenefits((list) => list.filter((_, j) => j !== i))}
                testID={`tier-editor-benefit-${i}-remove`}
              />
            </View>
          ))}
          {benefits.length < BENEFITS_MAX ? (
            <Button
              label={copy.editor.addBenefit}
              variant="ghost"
              size="sm"
              onPress={() => setBenefits((list) => [...list, ''])}
              testID="tier-editor-add-benefit"
            />
          ) : null}
        </View>
        {errors.form ? (
          <Text
            className="text-body-sm text-error"
            accessibilityLiveRegion="polite"
            testID="tier-editor-form-error">
            {errors.form}
          </Text>
        ) : null}
      </View>
      <Sheet
        visible={impact !== null}
        onClose={() => setImpact(null)}
        title={copy.editor.priceChangeTitle}
        testID="tier-editor-impact">
        <View className="gap-4">
          <Text className="text-body text-text" testID="tier-editor-impact-message">
            {impact}
          </Text>
          <Button
            label={copy.editor.priceChangeConfirm}
            onPress={() => save(true)}
            loading={saving}
            fullWidth
            testID="tier-editor-impact-confirm"
          />
          <Button
            label={copy.editor.priceChangeCancel}
            variant="ghost"
            onPress={() => setImpact(null)}
            fullWidth
            testID="tier-editor-impact-cancel"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

/** "You receive ₦X a month from each member": the server's fee preview, never worked out here. */
function TierFeeLine({ priceKobo }: { priceKobo: number | null }) {
  const online = useOnline();
  const fee = useFeePreview(priceKobo);
  if (priceKobo === null || priceKobo <= 0 || !online) return null;
  const ready = fee.data && fee.data.price.amountKobo === priceKobo;
  return (
    <Text
      className="text-body-sm text-text-muted"
      accessibilityLiveRegion="polite"
      testID="tier-editor-fee">
      {ready
        ? `${copy.editor.youReceive(formatKobo(fee.data!.youReceive.amountKobo))} (${fee.data!.label})`
        : copy.editor.feeChecking}
    </Text>
  );
}
