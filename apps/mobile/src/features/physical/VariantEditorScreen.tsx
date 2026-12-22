import {
  VARIANT_COMBINATIONS_MAX,
  VARIANT_OPTIONS_MAX,
  VARIANT_VALUES_MAX,
  type OwnProduct,
  type VariantInput,
  type VariantOption,
} from '@nexa/api-contract';
import { formatKobo, parseNairaToKobo } from '@nexa/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { useOwnProduct } from '@/features/products/use-own-product';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useOnline } from '@/lib/use-online';

import { copy } from './copy';
import { useSetVariants } from './use-physical';

type OptionDraft = { name: string; values: string[]; adding: string };
type RowDraft = { id?: string; priceText: string; stockText: string };

const words = copy.variants;

/** Rows are every pairing of the seller's choices (the seller's own list, nothing decided). */
function combos(options: VariantOption[]): Record<string, string>[] {
  let rows: Record<string, string>[] = [{}];
  for (const o of options) {
    rows = rows.flatMap((row) => o.values.map((v) => ({ ...row, [o.name]: v })));
  }
  return options.length === 0 ? [] : rows;
}

const keyOf = (options: VariantOption[], values: Record<string, string>) =>
  options.map((o) => (values[o.name] ?? '').toLowerCase()).join('|');

const labelOf = (options: VariantOption[], values: Record<string, string>) =>
  options.map((o) => values[o.name]).join(' · ');

function rowsFrom(product: OwnProduct): Record<string, RowDraft> {
  const physical = product.physical;
  const rows: Record<string, RowDraft> = {};
  for (const v of physical?.variants ?? []) {
    rows[keyOf(physical!.options, v.options)] = {
      id: v.id,
      // The seller's own figures, shown back for editing (formatting only).
      priceText: v.price ? formatKobo(v.price.amountKobo).replace(/^₦/, '') : '',
      stockText: String(v.stock),
    };
  }
  return rows;
}

/** /seller/products/[id]/variants: sizes and colours, each with its own stock and price. */
export function VariantEditorScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('physicalProducts');
  const product = useOwnProduct(id);

  if (!on) {
    return (
      <Screen testID="variants-unavailable" edges={['top', 'bottom']}>
        <EmptyState
          className="flex-1"
          icon="cube-outline"
          title={words.unavailable}
          testID="variants-unavailable-empty"
        />
      </Screen>
    );
  }
  if (product.isPending) {
    return (
      <Screen testID="variants-loading" edges={['top', 'bottom']}>
        <View className="gap-4 pt-6">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </View>
      </Screen>
    );
  }
  if (product.error || !product.data?.physical) {
    return (
      <Screen testID="variants-error" edges={['top', 'bottom']}>
        <ErrorState
          className="flex-1"
          variant={isOfflineError(product.error) ? 'offline' : 'error'}
          message={product.error ? errorMessage(product.error) : copy.editor.loadError}
          onRetry={() => void product.refetch()}
          testID="variants-error-state"
        />
      </Screen>
    );
  }
  return (
    <VariantEditor
      key={`${product.data.id}-${product.data.physical.version}`}
      product={product.data}
      onReload={() => void product.refetch()}
    />
  );
}

function VariantEditor({ product, onReload }: { product: OwnProduct; onReload: () => void }) {
  const physical = product.physical!;
  const online = useOnline();
  const save = useSetVariants(product.id);
  const [options, setOptions] = useState<OptionDraft[]>(() =>
    physical.options.map((o) => ({ name: o.name, values: o.values, adding: '' })),
  );
  const [rows, setRows] = useState<Record<string, RowDraft>>(() => rowsFrom(product));
  const [notice, setNotice] = useState<{ message: string; stale: boolean } | null>(null);

  const clean: VariantOption[] = options
    .map((o) => ({ name: o.name.trim(), values: o.values }))
    .filter((o) => o.name !== '' && o.values.length > 0);
  const list = combos(clean);
  const tooMany = list.length > VARIANT_COMBINATIONS_MAX;
  const basePrice = product.price ? formatKobo(product.price.amountKobo) : null;

  function setOption(i: number, patch: Partial<OptionDraft>) {
    setOptions((all) => all.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  }

  function addValue(i: number) {
    const o = options[i]!;
    const value = o.adding.trim().slice(0, 20);
    if (!value || o.values.some((v) => v.toLowerCase() === value.toLowerCase())) {
      setOption(i, { adding: '' });
      return;
    }
    setOption(i, { values: [...o.values, value].slice(0, VARIANT_VALUES_MAX), adding: '' });
  }

  function setRow(key: string, patch: Partial<RowDraft>) {
    setRows((all) => ({
      ...all,
      [key]: { ...(all[key] ?? { priceText: '', stockText: '' }), ...patch },
    }));
  }

  function onSave() {
    setNotice(null);
    const variants: VariantInput[] = [];
    for (const values of list) {
      const row = rows[keyOf(clean, values)] ?? { priceText: '', stockText: '' };
      let price: VariantInput['price'] = null;
      if (row.priceText.trim() !== '') {
        const kobo = parseNairaToKobo(row.priceText);
        if (kobo === null) {
          setNotice({ message: words.priceInvalid(labelOf(clean, values)), stale: false });
          return;
        }
        price = { amountKobo: kobo, currency: 'NGN' };
      }
      variants.push({
        ...(row.id ? { id: row.id } : {}),
        options: values,
        price,
        stock: row.stockText === '' ? 0 : Number(row.stockText),
      });
    }
    save.mutate(
      { options: clean, variants, expectedVersion: physical.version },
      {
        onSuccess: () => {
          if (router.canGoBack()) router.back();
        },
        onError: (error) =>
          setNotice({
            message: isOfflineError(error) ? copy.editor.offline : errorMessage(error),
            stale: errorCode(error) === 'STALE_VERSION',
          }),
      },
    );
  }

  return (
    <Screen
      testID="variant-editor"
      edges={['top', 'bottom']}
      footer={
        <Button
          label={words.save}
          onPress={onSave}
          loading={save.isPending}
          disabled={!online || tooMany}
          fullWidth
          testID="variants-save"
        />
      }>
      <View className="flex-row items-center gap-2 py-2">
        <IconButton
          icon="arrow-back"
          accessibilityLabel={copy.editor.close}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/store'))}
          className="-ml-3"
          testID="variants-back"
        />
        <Text
          className="flex-1 font-display text-title uppercase text-text"
          accessibilityRole="header">
          {words.title}
        </Text>
      </View>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 pb-8 pt-2"
        keyboardShouldPersistTaps="handled">
        <Text className="text-body-sm text-text-muted">{words.intro}</Text>
        {notice ? (
          <View className="gap-2">
            <InlineNotice tone="error" message={notice.message} testID="variants-notice" />
            {notice.stale ? (
              <Button
                label={words.reload}
                variant="secondary"
                size="sm"
                onPress={onReload}
                testID="variants-reload"
              />
            ) : null}
          </View>
        ) : null}

        {options.map((o, i) => (
          <View
            key={i}
            className="gap-3 rounded-lg border border-border p-3"
            testID={`variants-option-${i}`}>
            <View className="flex-row items-end gap-2">
              <View className="flex-1">
                <Input
                  label={words.optionName}
                  placeholder={i === 0 ? 'Size' : 'Colour'}
                  value={o.name}
                  onChangeText={(name) => setOption(i, { name: name.slice(0, 20) })}
                  testID={`variants-option-${i}-name`}
                />
              </View>
              <IconButton
                icon="trash-outline"
                accessibilityLabel={words.removeOption}
                onPress={() => setOptions((all) => all.filter((_, j) => j !== i))}
                testID={`variants-option-${i}-remove`}
              />
            </View>
            {o.name === '' ? (
              <View className="flex-row flex-wrap gap-2">
                {words.presets.map((preset) => (
                  <Chip
                    key={preset}
                    label={preset}
                    onPress={() => setOption(i, { name: preset })}
                    testID={`variants-option-${i}-preset-${preset.toLowerCase()}`}
                  />
                ))}
              </View>
            ) : null}
            <View className="flex-row flex-wrap gap-2">
              {o.values.map((v) => (
                <Chip
                  key={v}
                  label={`${v} ✕`}
                  selected
                  onPress={() => setOption(i, { values: o.values.filter((x) => x !== v) })}
                  accessibilityLabel={words.removeValue(v)}
                  testID={`variants-option-${i}-value-${v.toLowerCase()}`}
                />
              ))}
            </View>
            {o.values.length < VARIANT_VALUES_MAX ? (
              <View className="flex-row items-end gap-2">
                <View className="flex-1">
                  <Input
                    label={words.addValue}
                    placeholder={i === 0 ? 'M' : 'Blue'}
                    value={o.adding}
                    onChangeText={(adding) => setOption(i, { adding })}
                    onSubmitEditing={() => addValue(i)}
                    returnKeyType="done"
                    testID={`variants-option-${i}-add`}
                  />
                </View>
                <Button
                  label={words.add}
                  variant="secondary"
                  onPress={() => addValue(i)}
                  testID={`variants-option-${i}-add-button`}
                />
              </View>
            ) : (
              <Text className="text-caption text-text-muted">{words.valuesMax}</Text>
            )}
          </View>
        ))}
        {options.length < VARIANT_OPTIONS_MAX ? (
          <Button
            label={options.length === 0 ? words.addFirstOption : words.addOption}
            variant="secondary"
            onPress={() => setOptions((all) => [...all, { name: '', values: [], adding: '' }])}
            testID="variants-add-option"
          />
        ) : null}

        {tooMany ? (
          <InlineNotice tone="error" message={words.tooMany} testID="variants-too-many" />
        ) : null}
        {list.length > 0 && !tooMany ? (
          <View className="gap-3" testID="variants-rows">
            <Text
              className="font-display text-subheading uppercase text-text"
              accessibilityRole="header">
              {words.rowsTitle(list.length)}
            </Text>
            <Text className="text-caption text-text-muted">
              {basePrice ? words.priceHint(basePrice) : words.priceHintNone}
            </Text>
            {list.map((values) => {
              const key = keyOf(clean, values);
              const row = rows[key] ?? { priceText: '', stockText: '' };
              const label = labelOf(clean, values);
              const tid = `variants-row-${key.replace(/[^a-z0-9]+/g, '-')}`;
              return (
                <View key={key} className="gap-2 rounded-lg border border-border p-3" testID={tid}>
                  <Text className="text-body text-text">{label}</Text>
                  <View className="flex-row gap-3">
                    <View className="flex-1">
                      <Input
                        label={words.stock}
                        keyboardType="number-pad"
                        placeholder="0"
                        value={row.stockText}
                        onChangeText={(t) => setRow(key, { stockText: t.replace(/\D/g, '') })}
                        testID={`${tid}-stock`}
                      />
                    </View>
                    <View className="flex-1">
                      <Input
                        label={words.price}
                        prefix="₦"
                        keyboardType="decimal-pad"
                        placeholder={basePrice?.replace(/^₦/, '') ?? ''}
                        value={row.priceText}
                        onChangeText={(t) => setRow(key, { priceText: t.replace(/[^\d.,]/g, '') })}
                        testID={`${tid}-price`}
                      />
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}
        {options.length === 0 && physical.variants.length > 0 ? (
          <InlineNotice tone="info" message={words.removingAll} testID="variants-removing" />
        ) : null}
      </ScrollView>
    </Screen>
  );
}
