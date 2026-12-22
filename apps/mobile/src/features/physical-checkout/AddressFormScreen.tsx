import Ionicons from '@expo/vector-icons/Ionicons';
import type { DeliveryArea } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Button, Input, Screen, Sheet, Text, Toggle } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useDeliveryAreas } from '@/features/physical/use-physical';
import { isApiError } from '@nexa/api-contract';

import { errorMessage } from '@/lib/api/error-message';
import { normaliseNigerianPhone } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { checkoutCopy as words } from './copy';
import { useCheckoutDraft } from './draft-store';
import { useCreateAddress } from './use-physical-checkout';

type Fields = Partial<Record<'name' | 'phone' | 'street' | 'state' | 'lga', string>>;

/**
 * A new delivery address (R5). The phone is prefilled with the account's; states and areas
 * come from the server. The server checks everything again and answers with field errors.
 */
export function AddressFormScreen() {
  // R12: the same address book, opened to send a reward (no seller or rider involved).
  const forReward = useLocalSearchParams<{ for?: string }>().for === 'reward';
  const me = useAuthStore((s) => s.user);
  const areas = useDeliveryAreas();
  const create = useCreateAddress();
  const setAddress = useCheckoutDraft((s) => s.setAddress);
  const [name, setName] = useState(me?.displayName ?? '');
  const [phone, setPhone] = useState(me?.phone ?? '');
  const [street, setStreet] = useState('');
  const [state, setState] = useState<DeliveryArea | null>(null);
  const [lga, setLga] = useState('');
  const [landmark, setLandmark] = useState('');
  const [notes, setNotes] = useState('');
  const [isDefault, setIsDefault] = useState(true);
  const [picking, setPicking] = useState<'state' | 'lga' | null>(null);
  const [errors, setErrors] = useState<Fields>({});

  function save() {
    const parsed = normaliseNigerianPhone(phone);
    if (!parsed.ok) {
      setErrors({ phone: 'Enter a Nigerian mobile number.' });
      return;
    }
    create.mutate(
      {
        name,
        phone: parsed.e164,
        street,
        state: state?.slug ?? '',
        lga,
        landmark: landmark || null,
        notes: notes || null,
        isDefault,
      },
      {
        onSuccess: (address) => {
          setAddress(address.id);
          router.back();
        },
        onError: (e) => {
          const fields = isApiError(e)
            ? ((e.details as { fields?: Fields } | undefined)?.fields ?? {})
            : {};
          setErrors(fields);
          if (!Object.keys(fields).length) toast.show(errorMessage(e), 'error');
        },
      },
    );
  }

  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="address-form"
      footer={
        <Button
          label={words.save}
          fullWidth
          loading={create.isPending}
          onPress={save}
          testID="address-save"
        />
      }>
      <ItemHeader title={words.addressTitle} testID="address-header" />
      <View className="gap-4 px-5 pb-6">
        <Input
          label={words.name}
          kind="name"
          value={name}
          onChangeText={setName}
          error={errors.name}
          testID="address-name"
        />
        <Input
          label={words.phone}
          kind="phone"
          value={phone}
          onChangeText={setPhone}
          error={errors.phone}
          helper={forReward ? words.phoneHelperReward : words.phoneHelper}
          testID="address-phone"
        />
        <Input
          label={words.street}
          value={street}
          onChangeText={setStreet}
          error={errors.street}
          autoComplete="street-address"
          testID="address-street"
        />
        <PickerField
          label={words.state}
          value={state?.name ?? null}
          placeholder={words.chooseState}
          error={errors.state}
          onPress={() => setPicking('state')}
          testID="address-state"
        />
        {state?.lgas ? (
          <PickerField
            label={words.lga}
            value={lga || null}
            placeholder={words.chooseLga}
            error={errors.lga}
            onPress={() => setPicking('lga')}
            testID="address-lga"
          />
        ) : (
          <Input
            label={words.lga}
            value={lga}
            onChangeText={setLga}
            error={errors.lga}
            testID="address-lga-text"
          />
        )}
        <Input
          label={words.landmark}
          value={landmark}
          onChangeText={setLandmark}
          maxLength={80}
          testID="address-landmark"
        />
        <Input
          label={words.notes}
          value={notes}
          onChangeText={setNotes}
          maxLength={140}
          testID="address-notes"
        />
        <View className="min-h-12 flex-row items-center gap-3">
          <Text className="flex-1 text-body text-text">{words.makeDefault}</Text>
          <Toggle
            value={isDefault}
            onValueChange={setIsDefault}
            accessibilityLabel={words.makeDefault}
            testID="address-default"
          />
        </View>
      </View>

      <Sheet
        visible={picking !== null}
        onClose={() => setPicking(null)}
        title={picking === 'lga' ? words.chooseLga : words.chooseState}
        testID="address-picker">
        <ScrollView className="max-h-sheet-list" contentContainerClassName="gap-1 pb-4">
          {(picking === 'lga' ? (state?.lgas ?? []) : (areas.data ?? []).map((a) => a.name)).map(
            (label) => (
              <Pressable
                key={label}
                onPress={() => {
                  if (picking === 'lga') {
                    setLga(label);
                  } else {
                    const next = areas.data?.find((a) => a.name === label) ?? null;
                    if (next?.slug !== state?.slug) setLga('');
                    setState(next);
                  }
                  setPicking(null);
                }}
                accessibilityRole="button"
                className="min-h-12 justify-center rounded-md px-3 active:bg-surface-muted"
                testID={`address-picker-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
                <Text className="text-body text-text">{label}</Text>
              </Pressable>
            ),
          )}
        </ScrollView>
      </Sheet>
    </Screen>
  );
}

/** A field that opens a list (state, area). */
function PickerField({
  label,
  value,
  placeholder,
  error,
  onPress,
  testID,
}: {
  label: string;
  value: string | null;
  placeholder: string;
  error?: string;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="gap-1">
      <Text className="font-display text-label uppercase text-text-muted">{label}</Text>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ?? placeholder}`}
        testID={testID}
        className={
          error
            ? 'min-h-12 flex-row items-center rounded-md border border-error px-3'
            : 'min-h-12 flex-row items-center rounded-md border border-border px-3'
        }>
        <Text className={value ? 'flex-1 text-body text-text' : 'flex-1 text-body text-text-muted'}>
          {value ?? placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
      </Pressable>
      {error ? (
        <Text className="text-caption text-error" testID={`${testID}-error`}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
