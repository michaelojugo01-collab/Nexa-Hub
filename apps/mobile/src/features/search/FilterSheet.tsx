import Ionicons from '@expo/vector-icons/Ionicons';
import type { SearchFacets, SearchKind } from '@nexa/api-contract';
import { useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { Button, Chip, Input, Sheet, Text, Toggle } from '@/components';
import { useCampus, useMyCampus } from '@/features/campus/use-campus';
import { useDeliveryAreas } from '@/features/physical/use-physical';
import { useFeatureFlag } from '@/lib/flags';
import { koboToNairaInput } from '@/lib/money';
import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import {
  CAMPUS_DELIVERY_LABELS,
  campusScopeLabel,
  emptyFilters,
  nairaInputToKobo,
  MIN_RATING_CHOICE,
  MIN_RATING_LABEL,
  SORT_OPTIONS,
  STORE_SORTS,
  type SearchFilters,
} from './search-params';

type Props = {
  visible: boolean;
  onClose: () => void;
  filters: SearchFilters;
  kind: SearchKind;
  /** The server's options with counts (from the current results). */
  facets: SearchFacets | undefined;
  /** Category screens fix the category: it isn't offered here. */
  lockCategory?: boolean;
  onApply: (filters: SearchFilters) => void;
};

function Option({
  label,
  count,
  selected,
  onPress,
  testID,
}: {
  label: string;
  count?: number;
  selected: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={count === undefined ? label : `${label}, ${count} results`}
      testID={testID}
      className="min-h-12 flex-row items-center gap-3 py-2 active:opacity-80">
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={20}
        color={selected ? colors.primary : colors.textSubtle}
      />
      <Text className="flex-1 text-base text-text">{label}</Text>
      {count !== undefined ? <Text className="text-sm text-text-muted">{count}</Text> : null}
    </Pressable>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="pb-1 pt-4 text-sm font-display text-text">
      {children}
    </Text>
  );
}

/**
 * Filters and sort (F10): type, category and price from the server's facets (with counts),
 * plus "Under ₦2,000"-style quick picks the server chose. The buyer types naira; the app
 * sends kobo. Nothing is filtered on the phone: Apply sends the choice to the server.
 */
export function FilterSheet(props: Props) {
  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title="Filters and sort"
      testID="filter-sheet">
      {/* The Modal mounts this on each open, so the draft starts from the current filters. */}
      {props.visible ? <FilterBody {...props} /> : null}
    </Sheet>
  );
}

function FilterBody({ onClose, filters, kind, facets, lockCategory, onApply }: Props) {
  const { height } = useWindowDimensions();
  const [draft, setDraft] = useState(filters);
  const [minText, setMinText] = useState(
    filters.minKobo === null ? '' : koboToNairaInput(filters.minKobo),
  );
  const [maxText, setMaxText] = useState(
    filters.maxKobo === null ? '' : koboToNairaInput(filters.maxKobo),
  );

  const min = nairaInputToKobo(minText);
  const max = nairaInputToKobo(maxText);
  const priceError =
    min === 'invalid' || max === 'invalid'
      ? 'Enter an amount in naira, like 2,000'
      : min !== null && max !== null && min > max
        ? 'The lowest price can’t be more than the highest'
        : undefined;

  const setPrice = (minKobo: number | null, maxKobo: number | null) => {
    setMinText(minKobo === null ? '' : koboToNairaInput(minKobo));
    setMaxText(maxKobo === null ? '' : koboToNairaInput(maxKobo));
  };

  const physicalOn = useFeatureFlag('physicalProducts');
  const studentOn = useFeatureFlag('studentMarketplace');
  const reviewsOn = useFeatureFlag('reviews');
  const sorts = SORT_OPTIONS.filter(
    (o) =>
      (kind === 'products' || STORE_SORTS.includes(o.value)) &&
      (reviewsOn || o.value !== 'rating_desc'),
  );
  const products = kind === 'products';

  return (
    <>
      <ScrollView style={{ maxHeight: height * 0.6 }} keyboardShouldPersistTaps="handled">
        <Heading>Sort by</Heading>
        {sorts.map((o) => (
          <Option
            key={o.value}
            label={o.label}
            selected={draft.sort === o.value}
            onPress={() => setDraft({ ...draft, sort: o.value })}
            testID={`filter-sort-${o.value}`}
          />
        ))}

        {products ? (
          <>
            <Heading>Type</Heading>
            <Option
              label="Any type"
              selected={!draft.type}
              onPress={() => setDraft({ ...draft, type: null })}
              testID="filter-type-any"
            />
            {(facets?.types ?? []).map((t) => (
              <Option
                key={t.value}
                label={t.label}
                count={t.count}
                selected={draft.type === t.value}
                onPress={() => setDraft({ ...draft, type: t.value })}
                testID={`filter-type-${t.value}`}
              />
            ))}
          </>
        ) : null}

        {products && reviewsOn ? (
          <>
            <Heading>Rating</Heading>
            <View className="min-h-12 flex-row items-center gap-3">
              <Text className="flex-1 text-base text-text">{MIN_RATING_LABEL}</Text>
              <Toggle
                value={!!draft.minRating}
                onValueChange={(on) =>
                  setDraft({ ...draft, minRating: on ? MIN_RATING_CHOICE : null })
                }
                accessibilityLabel="Rated 4 stars and up"
                testID="filter-min-rating"
              />
            </View>
          </>
        ) : null}

        {products && physicalOn ? (
          <PhysicalFilters draft={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} />
        ) : null}

        {products && studentOn ? (
          <CampusFilters
            draft={draft}
            delivery={physicalOn}
            onChange={(patch) => setDraft({ ...draft, ...patch })}
          />
        ) : null}

        {!lockCategory ? (
          <>
            <Heading>Category</Heading>
            <Option
              label="Any category"
              selected={!draft.category}
              onPress={() => setDraft({ ...draft, category: null })}
              testID="filter-category-any"
            />
            {(facets?.categories ?? []).map((c) => (
              <Option
                key={c.value}
                label={c.label}
                count={products ? c.count : undefined}
                selected={draft.category === c.value}
                onPress={() => setDraft({ ...draft, category: c.value })}
                testID={`filter-category-${c.value}`}
              />
            ))}
          </>
        ) : null}

        {products ? (
          <>
            <Heading>Price</Heading>
            <View className="flex-row flex-wrap gap-2 pb-3">
              {(facets?.priceRanges ?? []).map((r) => {
                const on = min === r.minPriceKobo && max === r.maxPriceKobo;
                return (
                  <Pressable
                    key={r.label}
                    onPress={() => setPrice(r.minPriceKobo, r.maxPriceKobo)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${r.label}, ${r.count} results`}
                    hitSlop={4}
                    testID={`filter-price-${r.label}`}
                    className={cn(
                      'h-10 justify-center rounded-full border px-3 active:opacity-80',
                      on ? 'border-primary bg-primary' : 'border-border bg-surface',
                    )}>
                    <Text
                      className={cn('text-sm', on ? 'text-text-inverse' : 'text-text')}
                      numberOfLines={1}>
                      {r.label} · {r.count}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View className="flex-row gap-3">
              <Input
                className="flex-1"
                label="Lowest (₦)"
                prefix="₦"
                value={minText}
                onChangeText={setMinText}
                keyboardType="numeric"
                placeholder="0"
                testID="filter-price-min"
              />
              <Input
                className="flex-1"
                label="Highest (₦)"
                prefix="₦"
                value={maxText}
                onChangeText={setMaxText}
                keyboardType="numeric"
                placeholder="Any"
                testID="filter-price-max"
              />
            </View>
            {priceError ? (
              <Text className="pt-2 text-sm text-error" testID="filter-price-error">
                {priceError}
              </Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
      <View className="flex-row gap-3 pt-4">
        <Button
          label="Clear all"
          variant="secondary"
          onPress={() => {
            setDraft({
              ...emptyFilters,
              q: draft.q,
              category: lockCategory ? draft.category : null,
            });
            setPrice(null, null);
          }}
          className="flex-1"
          testID="filter-clear"
        />
        <Button
          label="Show results"
          disabled={!!priceError}
          onPress={() => {
            onApply({
              ...draft,
              minKobo: typeof min === 'number' ? min : null,
              maxKobo: typeof max === 'number' ? max : null,
            });
            onClose();
          }}
          className="flex-1"
          testID="filter-apply"
        />
      </View>
    </>
  );
}

/** R4: digital or physical, in stock only and "Delivers to" (the server filters). */
function PhysicalFilters({
  draft,
  onChange,
}: {
  draft: SearchFilters;
  onChange: (patch: Partial<SearchFilters>) => void;
}) {
  const areas = useDeliveryAreas();
  const physical = draft.productKind === 'physical';
  return (
    <>
      <Heading>What kind</Heading>
      <Option
        label="Anything"
        selected={!draft.productKind}
        onPress={() => onChange({ productKind: null, inStock: false, deliveryArea: null })}
        testID="filter-kind-any"
      />
      <Option
        label="Digital products"
        selected={draft.productKind === 'digital'}
        onPress={() => onChange({ productKind: 'digital', inStock: false, deliveryArea: null })}
        testID="filter-kind-digital"
      />
      <Option
        label="Physical items"
        selected={physical}
        onPress={() => onChange({ productKind: 'physical' })}
        testID="filter-kind-physical"
      />
      {physical ? (
        <>
          <View className="min-h-12 flex-row items-center gap-3">
            <Text className="flex-1 text-base text-text">In stock only</Text>
            <Toggle
              value={!!draft.inStock}
              onValueChange={(inStock) => onChange({ inStock })}
              accessibilityLabel="In stock only"
              testID="filter-in-stock"
            />
          </View>
          <Heading>Delivers to</Heading>
          <View className="flex-row flex-wrap gap-2 pb-2" testID="filter-areas">
            <Chip
              label="Anywhere"
              selected={!draft.deliveryArea}
              onPress={() => onChange({ deliveryArea: null })}
              testID="filter-area-any"
            />
            {(areas.data ?? []).map((a) => (
              <Chip
                key={a.slug}
                label={a.name}
                selected={draft.deliveryArea === a.slug}
                onPress={() => onChange({ deliveryArea: a.slug })}
                testID={`filter-area-${a.slug}`}
              />
            ))}
          </View>
        </>
      ) : null}
    </>
  );
}

/** R7: a campus (only, nearby or first), verified student sellers, campus delivery. */
function CampusFilters({
  draft,
  delivery,
  onChange,
}: {
  draft: SearchFilters;
  delivery: boolean;
  onChange: (patch: Partial<SearchFilters>) => void;
}) {
  const mine = useMyCampus();
  const named = useCampus(draft.campus ?? null);
  // The campus in the search, else the one this person browses.
  const campus = draft.campus ? named.data : mine.campus;
  return (
    <>
      <Heading>Campus</Heading>
      <Option
        label="Any campus"
        selected={!draft.campus}
        onPress={() => onChange({ campus: null, campusScope: undefined })}
        testID="filter-campus-any"
      />
      {campus ? (
        (['campus', 'nearby', 'everywhere'] as const).map((scope) => (
          <Option
            key={scope}
            label={campusScopeLabel(scope, campus.shortName)}
            selected={!!draft.campus && (draft.campusScope ?? 'everywhere') === scope}
            onPress={() => onChange({ campus: campus.id, campusScope: scope })}
            testID={`filter-campus-${scope}`}
          />
        ))
      ) : (
        <Text className="pb-2 text-body-sm text-text-muted">
          Choose your campus in the Student marketplace to filter by it.
        </Text>
      )}
      <View className="min-h-12 flex-row items-center gap-3">
        <Text className="flex-1 text-base text-text">Verified students only</Text>
        <Toggle
          value={!!draft.verifiedStudents}
          onValueChange={(verifiedStudents) => onChange({ verifiedStudents })}
          accessibilityLabel="Verified students only"
          testID="filter-verified-students"
        />
      </View>
      {delivery ? (
        <View className="flex-row flex-wrap gap-2 pb-2 pt-1">
          {(['campus_pickup', 'hostel_delivery'] as const).map((kind) => (
            <Chip
              key={kind}
              label={CAMPUS_DELIVERY_LABELS[kind]}
              selected={draft.campusDelivery === kind}
              onPress={() =>
                onChange({ campusDelivery: draft.campusDelivery === kind ? null : kind })
              }
              testID={`filter-delivery-${kind}`}
            />
          ))}
        </View>
      ) : null}
    </>
  );
}
