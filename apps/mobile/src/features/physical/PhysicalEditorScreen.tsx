import {
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_MIN_PRICE_KOBO,
  PRODUCT_TITLE_MAX,
  type ListingSuggestion,
  type OwnProduct,
  type ProductUpdate,
  type ProductVisibility,
  type StockStatus,
} from '@nexa/api-contract';
import { formatKobo, parseNairaToKobo } from '@nexa/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  IconButton,
  Input,
  PriceText,
  Screen,
  SegmentedControl,
  Skeleton,
  StepProgress,
  Text,
} from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { OriginalWorkTick } from '@/features/campus/OriginalWorkTick';
import { useStudentVerification } from '@/features/campus/use-student-verification';
import { LaunchHeader } from '@/features/launch/LaunchHeader';
import { usePublishProduct } from '@/features/products/use-product-actions';
import { useProductPricing } from '@/features/products/use-product-types';
import { track } from '@/lib/analytics';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';

import { copy } from './copy';
import {
  DeliveryFields,
  deliveryFormFrom,
  optionsFromForm,
  type DeliveryForm,
} from './DeliveryFields';
import { PhotoGrid } from './PhotoGrid';
import {
  useDeliveryAreas,
  useDeliveryDefaults,
  usePhysicalCategories,
  useSavePhysical,
  useSetDeliveryDefaults,
  useSuggestion,
} from './use-physical';

export const PHYSICAL_STEPS = ['photos', 'details', 'delivery', 'publish'] as const;
export type PhysicalStep = (typeof PHYSICAL_STEPS)[number];

const STOCK_BADGE: Record<
  StockStatus,
  {
    variant: 'success' | 'warning' | 'error';
    icon: 'checkmark-circle-outline' | 'alert-circle-outline' | 'close-circle-outline';
    label: string;
  }
> = {
  in_stock: { variant: 'success', icon: 'checkmark-circle-outline', label: 'In stock' },
  low_stock: { variant: 'warning', icon: 'alert-circle-outline', label: 'Low stock' },
  out_of_stock: { variant: 'error', icon: 'close-circle-outline', label: 'Out of stock' },
};

type DetailsForm = {
  title: string;
  categorySlug: string | null;
  priceText: string;
  description: string;
  stockText: string;
  lowStockText: string;
  tags: string[] | null;
};

function detailsFrom(product: OwnProduct): DetailsForm {
  const physical = product.physical;
  return {
    title: product.title,
    categorySlug: product.categorySlug || null,
    // The seller's own price shown back for editing (formatting only).
    priceText: product.price ? formatKobo(product.price.amountKobo).replace(/^₦/, '') : '',
    description: product.description,
    stockText: physical?.stock != null ? String(physical.stock) : '',
    lowStockText: String(physical?.lowStockThreshold ?? ''),
    tags: null,
  };
}

/**
 * R4 step 3: a physical listing in four short steps (photos → details → delivery → publish).
 * Each Next saves to the server; publishing is the server's decision (what's missing comes
 * back as an error and the screen goes to that step).
 */
export function PhysicalEditor({
  product,
  initialStep,
  inLaunch,
}: {
  product: OwnProduct;
  initialStep: PhysicalStep;
  inLaunch: boolean;
}) {
  const online = useOnline();
  const [step, setStep] = useState<PhysicalStep>(initialStep);
  const [details, setDetails] = useState<DetailsForm>(() => detailsFrom(product));
  const [delivery, setDelivery] = useState<DeliveryForm>(() => deliveryFormFrom(product.physical));
  const [visibility, setVisibility] = useState<ProductVisibility>(
    product.visibility === 'unlisted' ? 'unlisted' : 'public',
  );
  const [notice, setNotice] = useState<string | null>(null);
  // R7: the original-work tick (student sellers), saved with Publish.
  const [originalWork, setOriginalWork] = useState(!!product.originalWork?.acceptedAt);
  const save = useSavePhysical(product.id);
  const saveDefaults = useSetDeliveryDefaults();
  const publish = usePublishProduct();
  const defaults = useDeliveryDefaults();
  const areas = useDeliveryAreas();
  // R7: a verified student seller can also offer campus pickup and hostel delivery.
  const studentCheck = useStudentVerification();
  const campus = studentCheck.data?.status === 'verified' ? studentCheck.data.campus : null;
  const minKobo = useProductPricing().data?.minPrice.amountKobo ?? PRODUCT_MIN_PRICE_KOBO;
  const index = PHYSICAL_STEPS.indexOf(step);
  const isDraft = product.state === 'draft';
  const photoCount = product.physical?.photos.length ?? 0;
  const busy = save.isPending || saveDefaults.isPending || publish.isPending;

  function go(next: PhysicalStep) {
    setNotice(null);
    setStep(next);
  }

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace('/store');
  }

  function fail(error: unknown) {
    setNotice(isOfflineError(error) ? copy.editor.offline : errorMessage(error));
  }

  /** The details that changed, as one PATCH (null when something must be fixed first). */
  function detailsPatch(): ProductUpdate | null {
    const patch: ProductUpdate = {};
    const physical: NonNullable<ProductUpdate['physical']> = {};
    const title = details.title.trim();
    if (title !== product.title) patch.title = title;
    if (details.description.trim() !== product.description) {
      patch.description = details.description.trim();
    }
    if (details.categorySlug && details.categorySlug !== product.categorySlug) {
      patch.categorySlug = details.categorySlug;
    }
    if (details.tags) patch.tags = details.tags;
    if (details.priceText !== '') {
      const kobo = parseNairaToKobo(details.priceText);
      if (kobo === null) {
        setNotice('Enter a price in naira, like 8500 or 8,500.');
        return null;
      }
      if (kobo !== product.price?.amountKobo) patch.price = { amountKobo: kobo, currency: 'NGN' };
    }
    const hasVariants = (product.physical?.variants.length ?? 0) > 0;
    if (isDraft && !hasVariants && details.stockText !== '') {
      const stock = Number(details.stockText);
      if (stock !== product.physical?.stock) physical.stock = stock;
    }
    if (details.lowStockText !== '') {
      const low = Number(details.lowStockText);
      if (low !== product.physical?.lowStockThreshold) physical.lowStockThreshold = low;
    }
    if (Object.keys(physical).length > 0) patch.physical = physical;
    return patch;
  }

  async function saveDelivery(): Promise<boolean> {
    const hasDefaults = (defaults.data?.options.length ?? 0) > 0;
    const physical: NonNullable<ProductUpdate['physical']> = {};
    if (delivery.sizeClass && delivery.sizeClass !== product.physical?.sizeClass) {
      physical.sizeClass = delivery.sizeClass;
    }
    if (hasDefaults && delivery.useStoreDefaults) {
      physical.delivery = { useStoreDefaults: true };
    } else {
      const result = optionsFromForm(delivery, campus?.id ?? null);
      if ('error' in result) {
        setNotice(result.error);
        return false;
      }
      if (delivery.saveAsDefaults) {
        await saveDefaults.mutateAsync({ options: result.options });
        physical.delivery = { useStoreDefaults: true };
        setDelivery({ ...delivery, useStoreDefaults: true, saveAsDefaults: false });
      } else {
        physical.delivery = { useStoreDefaults: false, options: result.options };
      }
    }
    await save.mutateAsync({ physical });
    return true;
  }

  async function onNext() {
    setNotice(null);
    try {
      if (step === 'photos') {
        if (photoCount === 0) {
          setNotice(copy.photos.needOne);
          return;
        }
      } else if (step === 'details') {
        const patch = detailsPatch();
        if (!patch) return;
        if (Object.keys(patch).length > 0) {
          const saved = await save.mutateAsync(patch);
          setDetails({ ...detailsFrom(saved), tags: null });
        }
      } else if (step === 'delivery') {
        if (!(await saveDelivery())) return;
      }
      go(PHYSICAL_STEPS[index + 1]!);
    } catch (error) {
      fail(error);
    }
  }

  async function onPublish() {
    setNotice(null);
    if (product.originalWork && originalWork !== !!product.originalWork.acceptedAt) {
      try {
        await save.mutateAsync({ originalWorkAccepted: originalWork });
      } catch (error) {
        fail(error);
        return;
      }
    }
    publish.mutate(
      { id: product.id, visibility },
      {
        onSuccess: (published) => {
          track('product_published', { productId: published.id, inLaunch });
          router.replace({
            pathname: '/seller/products/[id]/published',
            params: inLaunch ? { id: published.id, launch: '1' } : { id: published.id },
          });
        },
        onError: (error) => {
          const code = errorCode(error);
          if (code === 'COVER_REQUIRED') setStep('photos');
          else if (code === 'ORIGINAL_WORK_REQUIRED') setStep('publish');
          else if (
            code === 'VALIDATION_ERROR' &&
            (product.physical?.delivery.options.length ?? 0) === 0
          ) {
            setStep('delivery');
          } else if (code && code !== 'NETWORK_ERROR') setStep('details');
          fail(error);
        },
      },
    );
  }

  return (
    <Screen
      testID="physical-editor"
      edges={['top', 'bottom']}
      footer={
        <View className="gap-2">
          {step !== 'publish' ? (
            <Button
              label={busy ? copy.editor.saving : copy.editor.next}
              onPress={() => void onNext()}
              loading={busy}
              disabled={!online && step !== 'photos'}
              fullWidth
              testID="physical-next"
            />
          ) : isDraft ? (
            <Button
              label={copy.editor.publish}
              onPress={() => void onPublish()}
              loading={busy}
              disabled={!online}
              fullWidth
              testID="physical-publish"
            />
          ) : (
            <Button label={copy.editor.done} onPress={leave} fullWidth testID="physical-done" />
          )}
          {!online ? (
            <Text className="text-center text-caption text-text-muted" testID="physical-offline">
              {copy.editor.offline}
            </Text>
          ) : null}
        </View>
      }>
      <View className="flex-row items-center gap-2 py-2">
        <IconButton
          icon={index === 0 ? 'close' : 'arrow-back'}
          accessibilityLabel={index === 0 ? copy.editor.close : copy.editor.back}
          onPress={() => (index === 0 ? leave() : go(PHYSICAL_STEPS[index - 1]!))}
          className="-ml-3"
          testID="physical-back"
        />
        <View className="flex-1 gap-1">
          {inLaunch && isDraft ? (
            <LaunchHeader step={2} detail={copy.editor.steps[step]} testID="physical-launch" />
          ) : (
            <StepProgress
              step={index + 1}
              total={PHYSICAL_STEPS.length}
              label={copy.editor.steps[step]}
              labelTestID="physical-step-label"
            />
          )}
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 pb-8 pt-2"
        keyboardShouldPersistTaps="handled">
        <Text
          className="font-display text-overline uppercase text-text-muted"
          testID="physical-type">
          {copy.editor.type}
        </Text>
        {notice ? <InlineNotice tone="error" message={notice} testID="physical-notice" /> : null}
        {step === 'photos' ? <PhotoGrid product={product} /> : null}
        {step === 'details' ? (
          <DetailsStep
            product={product}
            form={details}
            onChange={(patch) => setDetails((d) => ({ ...d, ...patch }))}
            minKobo={minKobo}
          />
        ) : null}
        {step === 'delivery' ? (
          defaults.isPending || areas.isPending ? (
            <View className="gap-3" testID="delivery-loading">
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-24 w-full" />
            </View>
          ) : (
            <DeliveryFields
              form={delivery}
              onChange={setDelivery}
              defaults={defaults.data?.options ?? []}
              areas={areas.data ?? []}
              campus={campus}
            />
          )
        ) : null}
        {step === 'publish' ? (
          <PublishStep
            product={product}
            visibility={visibility}
            onVisibility={setVisibility}
            onEdit={go}
            originalWork={originalWork}
            onOriginalWork={setOriginalWork}
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

// ── Details ─────────────────────────────────────────────────────────────────

function DetailsStep({
  product,
  form,
  onChange,
  minKobo,
}: {
  product: OwnProduct;
  form: DetailsForm;
  onChange: (patch: Partial<DetailsForm>) => void;
  minKobo: number;
}) {
  const categories = usePhysicalCategories();
  const titleLength = form.title.trim().length;
  const descLength = form.description.trim().length;
  const kobo = parseNairaToKobo(form.priceText);
  const minText = formatKobo(minKobo);
  const priceError =
    form.priceText === ''
      ? undefined
      : kobo === null
        ? 'Enter a price in naira, like 8500 or 8,500.'
        : kobo < minKobo
          ? `The minimum price is ${minText}`
          : undefined;
  const hasVariants = (product.physical?.variants.length ?? 0) > 0;
  const liveStock = product.state !== 'draft';

  return (
    <View className="gap-5" testID="physical-details">
      <SuggestionCard
        product={product}
        onUse={(s) =>
          onChange({
            ...(s.title ? { title: s.title } : {}),
            ...(s.categorySlug ? { categorySlug: s.categorySlug } : {}),
            ...(s.tags.length > 0 ? { tags: s.tags } : {}),
          })
        }
      />
      <Input
        label={copy.details.title}
        placeholder={copy.details.titlePlaceholder}
        value={form.title}
        onChangeText={(title) => onChange({ title })}
        error={
          titleLength > PRODUCT_TITLE_MAX
            ? `${titleLength}/${PRODUCT_TITLE_MAX} · Too long`
            : undefined
        }
        helper={`${titleLength}/${PRODUCT_TITLE_MAX}`}
        testID="physical-title"
      />
      <View className="gap-2" testID="physical-category">
        <Text className="font-display text-label uppercase text-text-muted">
          {copy.details.category}
        </Text>
        {categories.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : categories.error ? (
          <InlineNotice
            tone="error"
            message={errorMessage(categories.error)}
            testID="physical-category-error"
          />
        ) : (
          <>
            <View className="flex-row flex-wrap gap-2">
              {categories.data?.data.map((c) => (
                <Chip
                  key={c.slug}
                  label={c.name}
                  selected={form.categorySlug === c.slug}
                  onPress={() => onChange({ categorySlug: c.slug })}
                  testID={`physical-category-${c.slug}`}
                />
              ))}
            </View>
            {categories.data && categories.data.notAllowed.length > 0 ? (
              <Text className="text-caption text-text-muted" testID="physical-not-allowed">
                {copy.details.notAllowed} {categories.data.notAllowed.join(', ')}
              </Text>
            ) : null}
          </>
        )}
      </View>
      <Input
        label={copy.details.price}
        prefix="₦"
        placeholder="8500"
        keyboardType="decimal-pad"
        value={form.priceText}
        onChangeText={(priceText) => onChange({ priceText: priceText.replace(/[^\d.,]/g, '') })}
        error={priceError}
        helper={`Minimum ${minText}`}
        testID="physical-price"
      />
      {hasVariants ? null : liveStock ? null : (
        <Input
          label={copy.details.stock}
          placeholder="1"
          keyboardType="number-pad"
          value={form.stockText}
          onChangeText={(t) => onChange({ stockText: t.replace(/\D/g, '') })}
          helper={copy.details.stockHelper}
          testID="physical-stock"
        />
      )}
      <View className="gap-2" testID="physical-options">
        {hasVariants ? (
          <>
            <Text className="font-display text-label uppercase text-text-muted">
              {copy.variants.title}
            </Text>
            <Text className="text-body text-text" testID="physical-options-summary">
              {copy.details.optionsSummary(product.physical!.variants.length)}
            </Text>
          </>
        ) : (
          <Text className="text-caption text-text-muted">{copy.details.optionsHint}</Text>
        )}
        <Button
          label={hasVariants ? copy.details.editOptions : copy.details.options}
          variant="secondary"
          onPress={() =>
            router.push({ pathname: '/seller/products/[id]/variants', params: { id: product.id } })
          }
          testID="physical-options-edit"
        />
      </View>
      <Input
        label={copy.details.lowStock}
        keyboardType="number-pad"
        value={form.lowStockText}
        onChangeText={(t) => onChange({ lowStockText: t.replace(/\D/g, '').slice(0, 2) })}
        helper={copy.details.lowStockHelper}
        testID="physical-low-stock"
      />
      <Input
        label={copy.details.description}
        placeholder={copy.details.descriptionPlaceholder}
        multiline
        textAlignVertical="top"
        value={form.description}
        onChangeText={(description) => onChange({ description })}
        error={
          descLength > PRODUCT_DESCRIPTION_MAX
            ? `${descLength}/${PRODUCT_DESCRIPTION_MAX} · Too long`
            : undefined
        }
        helper={`${descLength}/${PRODUCT_DESCRIPTION_MAX}`}
        testID="physical-description"
      />
    </View>
  );
}

/** The server's vision model suggests a title and category from the cover photo. */
function SuggestionCard({
  product,
  onUse,
}: {
  product: OwnProduct;
  onUse: (s: ListingSuggestion) => void;
}) {
  const suggest = useSuggestion(product.id);
  const [hidden, setHidden] = useState(false);
  const categories = usePhysicalCategories();
  const cover = product.physical?.photos.find((p) => p.position === 0 && p.status === 'ready');
  if (!cover || hidden) return null;
  const s = suggest.data;
  if (!s) {
    return (
      <View className="gap-2" testID="suggest">
        <Button
          label={suggest.isPending ? copy.suggest.looking : copy.suggest.button}
          variant="secondary"
          loading={suggest.isPending}
          onPress={() => suggest.mutate(cover.id)}
          testID="suggest-button"
        />
        {suggest.error ? (
          <InlineNotice tone="error" message={errorMessage(suggest.error)} testID="suggest-error" />
        ) : null}
      </View>
    );
  }
  const categoryName = categories.data?.data.find((c) => c.slug === s.categorySlug)?.name;
  return (
    <Card className="gap-3" testID="suggest-card">
      <Text className="font-display text-label uppercase text-text-muted">
        {copy.suggest.title}
      </Text>
      {s.title ? (
        <Text className="text-body-lg text-text" testID="suggest-title">
          {s.title}
        </Text>
      ) : null}
      {categoryName ? <Text className="text-body-sm text-text-muted">{categoryName}</Text> : null}
      {s.confidence === 'low' ? (
        <Badge
          label={copy.suggest.low}
          variant="warning"
          icon="alert-circle-outline"
          testID="suggest-low"
        />
      ) : null}
      <Text className="text-caption text-text-muted">{copy.suggest.note}</Text>
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Button
            label={copy.suggest.use}
            size="sm"
            onPress={() => {
              onUse(s);
              setHidden(true);
            }}
            fullWidth
            testID="suggest-use"
          />
        </View>
        <View className="flex-1">
          <Button
            label={copy.suggest.dismiss}
            size="sm"
            variant="ghost"
            onPress={() => setHidden(true)}
            fullWidth
            testID="suggest-dismiss"
          />
        </View>
      </View>
    </Card>
  );
}

// ── Publish ─────────────────────────────────────────────────────────────────

function PublishStep({
  product,
  visibility,
  onVisibility,
  onEdit,
  originalWork,
  onOriginalWork,
}: {
  product: OwnProduct;
  originalWork: boolean;
  onOriginalWork: (accepted: boolean) => void;
  visibility: ProductVisibility;
  onVisibility: (v: ProductVisibility) => void;
  onEdit: (step: PhysicalStep) => void;
}) {
  const physical = product.physical;
  const cover = physical?.photos.find((p) => p.position === 0);
  const categories = usePhysicalCategories();
  const categoryName = categories.data?.data.find((c) => c.slug === product.categorySlug)?.name;
  const stock = physical ? STOCK_BADGE[physical.stockStatus] : null;
  return (
    <View className="gap-5" testID="physical-publish-step">
      <Text className="font-display text-subheading uppercase text-text" accessibilityRole="header">
        {copy.publish.title}
      </Text>
      <View className="flex-row gap-3">
        <View className="h-24 w-24 overflow-hidden rounded-md bg-surface-muted">
          {cover?.image ? (
            <Image
              source={{ uri: cover.image.small }}
              contentFit="cover"
              className="h-full w-full"
              accessible={false}
            />
          ) : null}
        </View>
        <View className="flex-1 gap-1">
          <Text
            className="text-body-lg text-text"
            numberOfLines={2}
            testID="physical-summary-title">
            {product.title}
          </Text>
          {product.price ? (
            <PriceText amountKobo={product.price.amountKobo} testID="physical-summary-price" />
          ) : null}
          {stock ? (
            <Badge
              label={stock.label}
              variant={stock.variant}
              icon={stock.icon}
              testID="physical-summary-stock"
            />
          ) : null}
        </View>
      </View>
      <SummaryRow
        label={copy.publish.photos}
        value={copy.photos.count(physical?.photos.length ?? 0, 5)}
        onEdit={() => onEdit('photos')}
        testID="summary-photos"
      />
      <SummaryRow
        label={copy.publish.category}
        value={categoryName ?? '—'}
        onEdit={() => onEdit('details')}
        testID="summary-category"
      />
      <SummaryRow
        label={copy.publish.delivery}
        value={
          physical?.delivery.options
            .map((o) => o.label ?? copy.delivery.kinds[o.kind])
            .join('\n') || '—'
        }
        onEdit={() => onEdit('delivery')}
        testID="summary-delivery"
      />
      <View className="gap-2">
        <Text className="font-display text-label uppercase text-text-muted">
          {copy.publish.visibility}
        </Text>
        <SegmentedControl
          options={[
            { value: 'public', label: 'Public' },
            { value: 'unlisted', label: 'Unlisted' },
          ]}
          value={visibility}
          onChange={onVisibility}
          accessibilityLabel={copy.publish.visibility}
          testID="physical-visibility"
        />
      </View>
      {product.originalWork?.required ? (
        <OriginalWorkTick
          rule={product.originalWork.rule}
          checked={originalWork}
          onChange={onOriginalWork}
        />
      ) : null}
      <InlineNotice tone="info" message={copy.publish.ordersLater} testID="physical-orders-later" />
    </View>
  );
}

function SummaryRow({
  label,
  value,
  onEdit,
  testID,
}: {
  label: string;
  value: string;
  onEdit: () => void;
  testID: string;
}) {
  return (
    <View className="flex-row items-start gap-3 border-b border-border pb-3" testID={testID}>
      <View className="flex-1 gap-1">
        <Text className="font-display text-label uppercase text-text-muted">{label}</Text>
        <Text className="text-body text-text">{value}</Text>
      </View>
      <Button
        label={copy.publish.edit}
        size="sm"
        variant="ghost"
        onPress={onEdit}
        accessibilityLabel={`${copy.publish.edit} ${label}`}
        testID={`${testID}-edit`}
      />
    </View>
  );
}
