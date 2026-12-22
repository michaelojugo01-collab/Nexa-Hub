import {
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_MIN_PRICE_KOBO,
  PRODUCT_TITLE_MAX,
  SERVICE_AREA_MAX,
  SERVICE_MEETING_NOTE_MAX,
  type OwnProduct,
  type ProductVisibility,
  type ServiceFormat,
} from '@nexa/api-contract';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppModal,
  Button,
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
import { LaunchHeader } from '@/features/launch/LaunchHeader';
import { ChoiceRow } from '@/features/physical-checkout/ChoiceRow';
import { reviewText } from '@/features/products/product-ui';
import { useOwnProduct } from '@/features/products/use-own-product';
import { usePublishProduct } from '@/features/products/use-product-actions';
import { saveStatusText } from '@/features/products/use-product-draft';
import { useProductPricing } from '@/features/products/use-product-types';
import { track } from '@/lib/analytics';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useOnline } from '@/lib/use-online';
import { ThemeScope } from '@/theme/ThemeProvider';

import { copy, FORMATS } from './copy';
import { PackagesEditor } from './PackagesEditor';
import { QuestionsEditor } from './QuestionsEditor';
import { ServiceBuyerView } from './ServiceBuyerView';
import { ServiceGallery } from './ServiceGallery';
import {
  clearServiceDraft,
  packageErrors,
  questionReady,
  useServiceDraft,
  type ServiceDraftValues,
} from './use-service-draft';
import { useServiceCategories } from './use-services';

export const SERVICE_STEPS = ['basics', 'gallery', 'packages', 'brief', 'publish'] as const;
export type ServiceStep = (typeof SERVICE_STEPS)[number];
const words = copy.editor;

/**
 * R9 step 3: a service listing in five short steps (the service → gallery → packages → your
 * questions → publish), saved as you type like every other product. What can be published is
 * the server's decision: a refusal comes back as a message and opens the step to fix.
 */
export function ServiceEditor({
  product,
  initialStep,
  inLaunch,
}: {
  product: OwnProduct;
  initialStep: ServiceStep;
  inLaunch: boolean;
}) {
  const online = useOnline();
  const retainers = useRetainers();
  const minKobo = useProductPricing().data?.minPrice.amountKobo ?? PRODUCT_MIN_PRICE_KOBO;
  const draft = useServiceDraft(product, online, minKobo);
  const { values, update } = draft;
  const [step, setStep] = useState<ServiceStep>(initialStep);
  const [visibility, setVisibility] = useState<ProductVisibility>(
    product.visibility === 'unlisted' ? 'unlisted' : 'public',
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const publish = usePublishProduct();
  const { refetch } = useOwnProduct(product.id);
  const index = SERVICE_STEPS.indexOf(step);
  // Like F4: a draft is published here, an unpublished one again from its menu (Republish).
  const isDraft = product.state === 'draft';
  const review = reviewText(product);

  function go(next: ServiceStep) {
    setNotice(null);
    setStep(next);
  }

  async function leave() {
    await draft.flush();
    if (router.canGoBack()) router.back();
    else router.replace('/store');
  }

  /** What must be finished on this step before moving on (the server checks again). */
  function unfinished(): string | null {
    if (step === 'basics') {
      if (!values.title.trim() || !values.categorySlug) return words.needBasics;
      if (values.format === 'in_person' && !values.area.trim()) return words.needArea;
    }
    if (step === 'gallery' && (product.service?.gallery?.length ?? 0) === 0) {
      return copy.gallery.needOne;
    }
    if (
      step === 'packages' &&
      values.packages.some((p) => Object.keys(packageErrors(p, minKobo)).length > 0)
    ) {
      return copy.packages.finish;
    }
    if (step === 'brief' && !values.questions.every(questionReady)) return copy.brief.finish;
    return null;
  }

  async function onNext() {
    const problem = unfinished();
    if (problem) {
      setNotice(problem);
      return;
    }
    // Offline: the phone keeps the work and the next step still opens.
    if (!(await draft.flush()) && online) return;
    go(SERVICE_STEPS[index + 1]!);
  }

  async function onPublish() {
    setNotice(null);
    if (!(await draft.flush())) return;
    publish.mutate(
      { id: product.id, visibility },
      {
        onSuccess: (published) => {
          clearServiceDraft(product.id);
          track('product_published', { productId: published.id, inLaunch });
          router.replace({
            pathname: '/seller/products/[id]/published',
            params: inLaunch ? { id: published.id, launch: '1' } : { id: published.id },
          });
        },
        onError: (error) => {
          const code = errorCode(error);
          if (code === 'LISTING_BLOCKED_ACADEMIC') {
            // R7: the server marked it not approved; its note is the explanation.
            setStep('basics');
            void refetch().then((r) => {
              if (!r.data?.review) setNotice(errorMessage(error));
            });
            return;
          }
          if (code === 'COVER_REQUIRED' || code === 'ASSET_NOT_READY') setStep('gallery');
          else if (code === 'VALIDATION_ERROR' && !product.service?.packages.length) {
            setStep('packages');
          } else if (code && code !== 'NETWORK_ERROR' && code !== 'ORIGINAL_WORK_REQUIRED') {
            setStep('basics');
          }
          setNotice(isOfflineError(error) ? words.offlinePublish : errorMessage(error));
        },
      },
    );
  }

  return (
    <Screen
      testID="service-editor"
      edges={['top', 'bottom']}
      footer={
        <View className="gap-2">
          {step !== 'publish' ? (
            <Button
              label={words.next}
              onPress={() => void onNext()}
              fullWidth
              testID="service-next"
            />
          ) : isDraft ? (
            <Button
              label={words.publish}
              onPress={() => void onPublish()}
              loading={publish.isPending}
              disabled={!online}
              fullWidth
              testID="service-publish"
            />
          ) : (
            <Button
              label={words.done}
              onPress={() => void leave()}
              fullWidth
              testID="service-done"
            />
          )}
          {!online && step === 'publish' ? (
            <Text className="text-center text-caption text-text-muted" testID="service-offline">
              {words.offlinePublish}
            </Text>
          ) : null}
        </View>
      }>
      <View className="flex-row items-center gap-2 py-2">
        <IconButton
          icon={index === 0 ? 'close' : 'arrow-back'}
          accessibilityLabel={index === 0 ? words.close : words.back}
          onPress={() => (index === 0 ? void leave() : go(SERVICE_STEPS[index - 1]!))}
          className="-ml-3"
          testID="service-back"
        />
        <View className="flex-1 gap-1">
          {inLaunch && isDraft ? (
            <LaunchHeader
              step={2}
              detail={words.steps[step]}
              beforeLeave={async () => {
                await draft.flush();
              }}
              testID="service-launch"
            />
          ) : (
            <StepProgress
              step={index + 1}
              total={SERVICE_STEPS.length}
              label={words.steps[step]}
              labelTestID="service-step-label"
            />
          )}
        </View>
      </View>
      <Text
        className="text-right text-caption text-text-muted"
        accessibilityLiveRegion="polite"
        testID="service-save-status">
        {saveStatusText(draft.status, online)}
      </Text>

      <ScrollView
        key={step}
        className="flex-1"
        contentContainerClassName="gap-5 pb-8 pt-2"
        keyboardShouldPersistTaps="handled">
        <Text
          className="font-display text-overline uppercase text-text-muted"
          testID="service-type">
          {product.typeName}
        </Text>
        {review ? (
          <InlineNotice
            tone={product.review?.status === 'not_approved' ? 'error' : 'info'}
            message={review}
            testID="service-review"
          />
        ) : null}
        {draft.status === 'error' && draft.error ? (
          <InlineNotice tone="error" message={draft.error} testID="service-save-error" />
        ) : null}
        {notice ? <InlineNotice tone="error" message={notice} testID="service-notice" /> : null}
        {step === 'basics' ? (
          <BasicsStep typeCode={product.typeCode} values={values} update={update} />
        ) : null}
        {step === 'gallery' ? <ServiceGallery product={product} /> : null}
        {step === 'packages' ? (
          <PackagesEditor
            packages={values.packages}
            saved={product.service?.packages ?? []}
            minKobo={minKobo}
            retainers={retainers}
            onChange={(packages) => update({ packages })}
          />
        ) : null}
        {step === 'brief' ? (
          <QuestionsEditor
            questions={values.questions}
            onChange={(questions) => update({ questions })}
          />
        ) : null}
        {step === 'publish' ? (
          <PublishStep
            product={product}
            values={values}
            update={update}
            visibility={visibility}
            canChangeVisibility={isDraft}
            onVisibility={setVisibility}
            onEdit={go}
            onPreview={() => setPreviewing(true)}
          />
        ) : null}
      </ScrollView>

      <AppModal
        visible={previewing}
        animationType="slide"
        onRequestClose={() => setPreviewing(false)}>
        <ThemeScope>
          <SafeAreaView className="flex-1 bg-bg" testID="service-preview">
            <View className="flex-row items-center justify-between px-5 py-2">
              <Text className="font-display text-subheading text-text">
                {copy.publish.previewTitle}
              </Text>
              <Button
                label={words.close}
                size="sm"
                variant="ghost"
                onPress={() => setPreviewing(false)}
                testID="service-preview-close"
              />
            </View>
            <OwnPreview product={product} />
          </SafeAreaView>
        </ThemeScope>
      </AppModal>
    </Screen>
  );
}

// ── The service ─────────────────────────────────────────────────────────────

/** Retainers run on the memberships engine, so both flags are needed (the server checks too). */
function useRetainers() {
  const retainers = useFeatureFlag('retainers');
  const memberships = useFeatureFlag('memberships');
  return retainers && memberships;
}

function BasicsStep({
  typeCode,
  values,
  update,
}: {
  typeCode: string;
  values: ServiceDraftValues;
  update: (patch: Partial<ServiceDraftValues>) => void;
}) {
  const categories = useServiceCategories(typeCode);
  const retainers = useRetainers();
  const title = values.title.trim().length;
  const description = values.description.trim().length;
  const area = values.area.trim().length;
  const meeting = values.meetingNote.trim().length;
  const over = (n: number, max: number) => (n > max ? words.tooLong(n, max) : undefined);
  // Ongoing work is sold as a monthly retainer (Part B, its own flag).
  const formats = (Object.keys(FORMATS) as ServiceFormat[]).filter(
    (f) => f !== 'ongoing' || retainers || values.format === 'ongoing',
  );

  return (
    <View className="gap-5" testID="service-basics">
      <Input
        label={words.title}
        placeholder={words.titlePlaceholder}
        value={values.title}
        onChangeText={(t) => update({ title: t })}
        error={over(title, PRODUCT_TITLE_MAX)}
        helper={`${title}/${PRODUCT_TITLE_MAX}`}
        testID="service-title"
      />
      <View className="gap-3" testID="service-category">
        <Text className="font-display text-label uppercase text-text-muted">{words.category}</Text>
        {categories.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : categories.error ? (
          <InlineNotice
            tone="error"
            message={errorMessage(categories.error)}
            testID="service-category-error">
            <Button
              label={copy.files.retry}
              size="sm"
              variant="secondary"
              onPress={() => void categories.refetch()}
              className="self-start"
              testID="service-category-retry"
            />
          </InlineNotice>
        ) : (
          <View className="flex-row flex-wrap gap-2">
            {categories.data.map((c) => (
              <Chip
                key={c.slug}
                label={c.name}
                selected={values.categorySlug === c.slug}
                onPress={() => update({ categorySlug: c.slug })}
                testID={`service-category-${c.slug}`}
              />
            ))}
          </View>
        )}
      </View>
      <Input
        label={words.description}
        placeholder={words.descriptionPlaceholder}
        multiline
        textAlignVertical="top"
        value={values.description}
        onChangeText={(t) => update({ description: t })}
        error={over(description, PRODUCT_DESCRIPTION_MAX)}
        helper={`${description}/${PRODUCT_DESCRIPTION_MAX}`}
        testID="service-description"
      />
      <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={words.format}>
        <Text className="font-display text-label uppercase text-text-muted">{words.format}</Text>
        {formats.map((f) => (
          <ChoiceRow
            key={f}
            title={FORMATS[f].title}
            detail={FORMATS[f].detail}
            selected={values.format === f}
            onPress={() => update({ format: f })}
            testID={`service-format-${f}`}
          />
        ))}
      </View>
      {values.format === 'live_online' ? (
        <Input
          label={words.meetingNote}
          placeholder={words.meetingNotePlaceholder}
          multiline
          textAlignVertical="top"
          value={values.meetingNote}
          onChangeText={(meetingNote) => update({ meetingNote })}
          error={over(meeting, SERVICE_MEETING_NOTE_MAX)}
          helper={`${meeting}/${SERVICE_MEETING_NOTE_MAX}`}
          testID="service-meeting-note"
        />
      ) : null}
      {values.format === 'in_person' ? (
        <Input
          label={words.area}
          placeholder={words.areaPlaceholder}
          value={values.area}
          onChangeText={(a) => update({ area: a })}
          error={over(area, SERVICE_AREA_MAX)}
          testID="service-area"
        />
      ) : null}
    </View>
  );
}

// ── Publish ─────────────────────────────────────────────────────────────────

function PublishStep({
  product,
  values,
  update,
  visibility,
  canChangeVisibility,
  onVisibility,
  onEdit,
  onPreview,
}: {
  product: OwnProduct;
  values: ServiceDraftValues;
  update: (patch: Partial<ServiceDraftValues>) => void;
  visibility: ProductVisibility;
  canChangeVisibility: boolean;
  onVisibility: (v: ProductVisibility) => void;
  onEdit: (step: ServiceStep) => void;
  onPreview: () => void;
}) {
  const service = product.service;
  const category = useServiceCategories(product.typeCode).data?.find(
    (c) => c.slug === product.categorySlug,
  );
  const cover = service?.gallery?.[0]?.url;
  return (
    <View className="gap-5" testID="service-publish-step">
      <Text className="font-display text-subheading uppercase text-text" accessibilityRole="header">
        {copy.publish.title}
      </Text>
      <View className="flex-row gap-3">
        <View className="h-24 w-24 overflow-hidden rounded-md bg-surface-muted">
          {cover ? (
            <Image
              source={{ uri: cover }}
              contentFit="cover"
              className="h-full w-full"
              accessible={false}
            />
          ) : null}
        </View>
        <View className="flex-1 gap-1">
          <Text
            className="font-display text-subheading text-text"
            numberOfLines={3}
            testID="service-summary-title">
            {product.title}
          </Text>
          <Text className="text-body-sm text-text-muted">{service?.formatLabel}</Text>
        </View>
      </View>
      <Button
        label={copy.publish.preview}
        variant="secondary"
        onPress={onPreview}
        fullWidth
        testID="service-preview-open"
      />
      <SummaryRow
        label={copy.publish.category}
        value={category?.name ?? '—'}
        onEdit={() => onEdit('basics')}
        testID="service-summary-category"
      />
      <SummaryRow
        label={copy.publish.gallery}
        value={copy.brief.count(service?.gallery?.length ?? 0, 5)}
        onEdit={() => onEdit('gallery')}
        testID="service-summary-gallery"
      />
      <SummaryRow
        label={copy.publish.packages}
        onEdit={() => onEdit('packages')}
        testID="service-summary-packages">
        {service?.packages.map((p) => (
          <View key={p.id} className="flex-row items-center justify-between gap-3">
            <Text className="flex-1 text-body text-text">
              {`${p.name} · ${p.deliveryLabel} · ${p.revisionsLabel}`}
            </Text>
            <PriceText amountKobo={p.price.amountKobo} size="sm" />
          </View>
        ))}
      </SummaryRow>
      <SummaryRow
        label={copy.publish.questions}
        value={service?.requirements.map((q) => q.prompt).join('\n') || copy.publish.noQuestions}
        onEdit={() => onEdit('brief')}
        testID="service-summary-questions"
      />
      {canChangeVisibility ? (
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
            testID="service-visibility"
          />
        </View>
      ) : null}
      {product.originalWork?.required ? (
        <OriginalWorkTick
          rule={product.originalWork.rule}
          checked={values.originalWork}
          onChange={(originalWork) => update({ originalWork })}
        />
      ) : null}
    </View>
  );
}

function SummaryRow({
  label,
  value,
  children,
  onEdit,
  testID,
}: {
  label: string;
  value?: string;
  children?: React.ReactNode;
  onEdit: () => void;
  testID: string;
}) {
  return (
    <View className="gap-1 border-b border-border pb-3" testID={testID}>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="font-display text-label uppercase text-text-muted">{label}</Text>
        <Button
          label={copy.publish.edit}
          size="sm"
          variant="ghost"
          onPress={onEdit}
          accessibilityLabel={`${copy.publish.edit} ${label}`}
          className="-mr-4"
          testID={`${testID}-edit`}
        />
      </View>
      {value !== undefined ? <Text className="text-body text-text">{value}</Text> : children}
    </View>
  );
}

/** The seller's own listing, as buyers will see it (from what the server has saved). */
function OwnPreview({ product }: { product: OwnProduct }) {
  if (!product.service) return null;
  return (
    <ServiceBuyerView
      title={product.title}
      typeName={product.typeName}
      description={product.description}
      images={(product.service.gallery ?? []).flatMap((g) => (g.url ? [g.url] : []))}
      service={product.service}
      store={{
        slug: product.store.slug,
        name: product.store.name,
        avatarUrl: null,
        verified: false,
      }}
      preview
      testID="service-preview-view"
    />
  );
}
