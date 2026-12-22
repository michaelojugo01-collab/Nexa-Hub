import type {
  DeliveryArea,
  DeliveryOption,
  DeliveryOptionKind,
  PhysicalDetails,
  SizeClass,
} from '@nexa/api-contract';
import { formatKobo, parseNairaToKobo } from '@nexa/ui';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Button,
  Chip,
  IconButton,
  Input,
  SegmentedControl,
  Sheet,
  Text,
  Toggle,
} from '@/components';

import { copy } from './copy';

const KINDS: DeliveryOptionKind[] = ['pickup', 'local_delivery', 'nationwide'];
const SIZES: SizeClass[] = ['small', 'medium', 'large', 'bulky'];
const MAX_OPTIONS = 3;

/** One option as the seller types it (text until it is sent). */
export type OptionForm = {
  kind: DeliveryOptionKind;
  areas: string[];
  feeText: string;
  etaMinText: string;
  etaMaxText: string;
  note: string;
};

export type DeliveryForm = {
  useStoreDefaults: boolean;
  options: OptionForm[];
  saveAsDefaults: boolean;
  sizeClass: SizeClass | null;
};

function blankOption(kind: DeliveryOptionKind = 'pickup'): OptionForm {
  return { kind, areas: [], feeText: '', etaMinText: '', etaMaxText: '', note: '' };
}

function toForm(option: DeliveryOption): OptionForm {
  return {
    kind: option.kind,
    areas: option.areas,
    // The seller's own fee shown back as they typed it (no maths, formatting only).
    feeText: option.fee ? formatKobo(option.fee.amountKobo).replace(/^₦/, '') : '',
    etaMinText: option.etaDays ? String(option.etaDays.min) : '',
    etaMaxText: option.etaDays ? String(option.etaDays.max) : '',
    note: option.note ?? '',
  };
}

export function deliveryFormFrom(physical: PhysicalDetails | null | undefined): DeliveryForm {
  const delivery = physical?.delivery;
  const own = delivery && !delivery.useStoreDefaults ? delivery.options.map(toForm) : [];
  return {
    useStoreDefaults: delivery?.useStoreDefaults ?? true,
    options: own.length > 0 ? own : [blankOption()],
    saveAsDefaults: false,
    sizeClass: physical?.sizeClass ?? null,
  };
}

/** The options to send, or the first thing to fix (the server checks everything again). */
export function optionsFromForm(
  form: DeliveryForm,
): { options: DeliveryOption[] } | { error: string } {
  const options: DeliveryOption[] = [];
  for (const o of form.options) {
    let fee: DeliveryOption['fee'] = null;
    if (o.feeText.trim() !== '') {
      const kobo = parseNairaToKobo(o.feeText);
      if (kobo === null) return { error: 'Enter the fee in naira, like 2500, or leave it empty.' };
      fee = kobo === 0 ? null : { amountKobo: kobo, currency: 'NGN' };
    }
    let etaDays: DeliveryOption['etaDays'] = null;
    if (o.etaMinText !== '' || o.etaMaxText !== '') {
      const min = Number(o.etaMinText || o.etaMaxText);
      const max = Number(o.etaMaxText || o.etaMinText);
      if (!Number.isInteger(min) || !Number.isInteger(max)) {
        return { error: 'Enter days as whole numbers.' };
      }
      etaDays = { min, max };
    }
    options.push({
      kind: o.kind,
      areas: o.kind === 'nationwide' ? [] : o.areas,
      fee,
      etaDays,
      note: o.note.trim() === '' ? null : o.note.trim(),
    });
  }
  return { options };
}

/** R4 delivery step: the store's usual options, or this item's own, plus the parcel size. */
export function DeliveryFields({
  form,
  onChange,
  defaults,
  areas,
  testID = 'delivery-fields',
}: {
  form: DeliveryForm;
  onChange: (form: DeliveryForm) => void;
  /** The store's usual options from the server (labels included). */
  defaults: DeliveryOption[];
  areas: DeliveryArea[];
  testID?: string;
}) {
  const hasDefaults = defaults.length > 0;
  const usingDefaults = hasDefaults && form.useStoreDefaults;
  const set = (patch: Partial<DeliveryForm>) => onChange({ ...form, ...patch });
  const setOption = (i: number, patch: Partial<OptionForm>) =>
    set({ options: form.options.map((o, j) => (j === i ? { ...o, ...patch } : o)) });

  return (
    <View className="gap-5" testID={testID}>
      <View className="gap-1">
        <Text
          className="font-display text-subheading uppercase text-text"
          accessibilityRole="header">
          {copy.delivery.title}
        </Text>
        <Text className="text-body-sm text-text-muted">{copy.delivery.intro}</Text>
      </View>

      {hasDefaults ? (
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-body text-text">{copy.delivery.useDefaults}</Text>
          <Toggle
            value={form.useStoreDefaults}
            onValueChange={(useStoreDefaults) => set({ useStoreDefaults })}
            accessibilityLabel={copy.delivery.useDefaults}
            testID={`${testID}-use-defaults`}
          />
        </View>
      ) : (
        <Text className="text-body-sm text-text-muted" testID={`${testID}-no-defaults`}>
          {copy.delivery.defaultsNone}
        </Text>
      )}

      {usingDefaults ? (
        <View className="gap-2" testID={`${testID}-defaults`}>
          {defaults.map((o, i) => (
            <View key={i} className="rounded-lg border border-border p-3">
              <Text className="text-body text-text">{o.label ?? copy.delivery.kinds[o.kind]}</Text>
              {o.note ? <Text className="text-caption text-text-muted">{o.note}</Text> : null}
            </View>
          ))}
        </View>
      ) : (
        <View className="gap-4">
          {form.options.map((o, i) => (
            <OptionEditor
              key={i}
              option={o}
              areas={areas}
              canRemove={form.options.length > 1}
              onChange={(patch) => setOption(i, patch)}
              onRemove={() => set({ options: form.options.filter((_, j) => j !== i) })}
              testID={`${testID}-option-${i}`}
            />
          ))}
          {form.options.length < MAX_OPTIONS ? (
            <Button
              label={copy.delivery.add}
              variant="secondary"
              onPress={() => set({ options: [...form.options, blankOption('local_delivery')] })}
              testID={`${testID}-add`}
            />
          ) : (
            <Text className="text-caption text-text-muted">{copy.delivery.max}</Text>
          )}
          <View className="flex-row items-center justify-between gap-3">
            <Text className="flex-1 text-body text-text">{copy.delivery.saveAsDefaults}</Text>
            <Toggle
              value={form.saveAsDefaults}
              onValueChange={(saveAsDefaults) => set({ saveAsDefaults })}
              accessibilityLabel={copy.delivery.saveAsDefaults}
              testID={`${testID}-save-defaults`}
            />
          </View>
        </View>
      )}

      <View className="gap-2">
        <Text className="font-display text-label uppercase text-text-muted">
          {copy.delivery.size}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {SIZES.map((size) => (
            <Chip
              key={size}
              label={copy.delivery.sizes[size]}
              selected={form.sizeClass === size}
              onPress={() => set({ sizeClass: size })}
              testID={`${testID}-size-${size}`}
            />
          ))}
        </View>
        {form.sizeClass ? (
          <Text className="text-caption text-text-muted">
            {copy.delivery.sizeHints[form.sizeClass]}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function OptionEditor({
  option,
  areas,
  canRemove,
  onChange,
  onRemove,
  testID,
}: {
  option: OptionForm;
  areas: DeliveryArea[];
  canRemove: boolean;
  onChange: (patch: Partial<OptionForm>) => void;
  onRemove: () => void;
  testID: string;
}) {
  const [picking, setPicking] = useState(false);
  const names = option.areas.map((slug) => areas.find((a) => a.slug === slug)?.name ?? slug);
  return (
    <View className="gap-3 rounded-lg border border-border p-3" testID={testID}>
      <View className="flex-row items-center justify-between">
        <Text className="font-display text-label uppercase text-text-muted">
          {copy.delivery.kind}
        </Text>
        {canRemove ? (
          <IconButton
            icon="trash-outline"
            accessibilityLabel={copy.delivery.remove}
            onPress={onRemove}
            testID={`${testID}-remove`}
          />
        ) : null}
      </View>
      <SegmentedControl
        options={KINDS.map((kind) => ({ value: kind, label: copy.delivery.kinds[kind] }))}
        value={option.kind}
        onChange={(kind) => onChange({ kind })}
        accessibilityLabel={copy.delivery.kind}
        testID={`${testID}-kind`}
      />
      {option.kind !== 'nationwide' ? (
        <View className="gap-1">
          <Text className="font-display text-label uppercase text-text-muted">
            {copy.delivery.areas}
          </Text>
          {names.length > 0 ? (
            <Text className="text-body text-text" testID={`${testID}-areas`}>
              {names.join(', ')}
            </Text>
          ) : null}
          <Button
            label={
              names.length > 0 ? copy.delivery.areasCount(names.length) : copy.delivery.chooseAreas
            }
            variant="secondary"
            size="sm"
            onPress={() => setPicking(true)}
            testID={`${testID}-choose-areas`}
          />
        </View>
      ) : null}
      <Input
        label={copy.delivery.fee}
        prefix="₦"
        placeholder="0"
        keyboardType="decimal-pad"
        value={option.feeText}
        onChangeText={(feeText) => onChange({ feeText: feeText.replace(/[^\d.,]/g, '') })}
        testID={`${testID}-fee`}
      />
      {option.kind !== 'pickup' ? (
        <View className="gap-1">
          <Text className="font-display text-label uppercase text-text-muted">
            {copy.delivery.days}
          </Text>
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Input
                label={copy.delivery.from}
                keyboardType="number-pad"
                value={option.etaMinText}
                onChangeText={(t) => onChange({ etaMinText: t.replace(/\D/g, '') })}
                testID={`${testID}-eta-min`}
              />
            </View>
            <View className="flex-1">
              <Input
                label={copy.delivery.to}
                keyboardType="number-pad"
                value={option.etaMaxText}
                onChangeText={(t) => onChange({ etaMaxText: t.replace(/\D/g, '') })}
                testID={`${testID}-eta-max`}
              />
            </View>
          </View>
        </View>
      ) : null}
      <Input
        label={copy.delivery.note}
        placeholder={copy.delivery.notePlaceholder}
        value={option.note}
        onChangeText={(note) => onChange({ note: note.slice(0, 140) })}
        testID={`${testID}-note`}
      />
      <AreaSheet
        visible={picking}
        areas={areas}
        selected={option.areas}
        onChange={(next) => onChange({ areas: next })}
        onClose={() => setPicking(false)}
        testID={`${testID}-area-sheet`}
      />
    </View>
  );
}

function AreaSheet({
  visible,
  areas,
  selected,
  onChange,
  onClose,
  testID,
}: {
  visible: boolean;
  areas: DeliveryArea[];
  selected: string[];
  onChange: (slugs: string[]) => void;
  onClose: () => void;
  testID: string;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? areas.filter((a) => a.name.toLowerCase().includes(q)) : areas;
  return (
    <Sheet visible={visible} onClose={onClose} title={copy.delivery.chooseAreas} testID={testID}>
      <View className="gap-3 pb-2">
        <Input
          label={copy.delivery.searchAreas}
          value={query}
          onChangeText={setQuery}
          clearable
          testID={`${testID}-search`}
        />
        <ScrollView className="max-h-sheet-search" keyboardShouldPersistTaps="handled">
          <View className="flex-row flex-wrap gap-2">
            {shown.map((a) => {
              const on = selected.includes(a.slug);
              return (
                <Chip
                  key={a.slug}
                  label={a.name}
                  selected={on}
                  onPress={() =>
                    onChange(on ? selected.filter((s) => s !== a.slug) : [...selected, a.slug])
                  }
                  testID={`${testID}-${a.slug}`}
                />
              );
            })}
          </View>
        </ScrollView>
        <Button label={copy.editor.done} onPress={onClose} testID={`${testID}-done`} />
      </View>
    </Sheet>
  );
}
