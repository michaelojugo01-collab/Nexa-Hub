import {
  SERVICE_DELIVERY_DAYS_MAX,
  SERVICE_DELIVERY_DAYS_MIN,
  SERVICE_INCLUDES_MAX,
  SERVICE_PACKAGES_MAX,
  SERVICE_REVISIONS_MAX,
  type ServicePackage,
} from '@nexa/api-contract';
import { parseNairaToKobo } from '@nexa/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, Input, PriceText, Text } from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';

import { copy } from './copy';
import { SwitchRow } from './QuestionsEditor';
import { blankPackage, packageErrors, type PackageForm } from './use-service-draft';

const words = copy.packages;
const REVISIONS = Array.from({ length: SERVICE_REVISIONS_MAX + 1 }, (_, i) => i);

/** 1–3 packages, one open at a time. "You receive" is the server's figure for the saved price. */
export function PackagesEditor({
  packages,
  saved,
  minKobo,
  retainers = false,
  onChange,
  testID = 'packages',
}: {
  packages: PackageForm[];
  /** The packages as the server has them (for what the seller receives). */
  saved: ServicePackage[];
  minKobo: number;
  /** R9-D12: one package can be a monthly retainer (its own flag). */
  retainers?: boolean;
  onChange: (packages: PackageForm[]) => void;
  testID?: string;
}) {
  const [openKey, setOpenKey] = useState(packages[0]?.key ?? '');
  const index = Math.max(
    0,
    packages.findIndex((p) => p.key === openKey),
  );
  const p = packages[index];
  if (!p) return null;
  const errors = packageErrors(p, minKobo);
  const onServer = saved.find((s) => s.id === p.id);
  const receives =
    onServer && onServer.price.amountKobo === parseNairaToKobo(p.priceText)
      ? onServer.youReceive
      : null;

  const set = (patch: Partial<PackageForm>) =>
    onChange(packages.map((x) => (x.key === p.key ? { ...x, ...patch } : x)));

  function add() {
    const next = blankPackage(packages.length);
    onChange([...packages, next]);
    setOpenKey(next.key);
  }

  function remove() {
    const rest = packages.filter((x) => x.key !== p!.key);
    onChange(rest);
    setOpenKey(rest[0]?.key ?? '');
  }

  return (
    <View className="gap-5" testID={testID}>
      <Text className="text-body-sm text-text-muted">{words.intro}</Text>
      <View className="flex-row flex-wrap gap-2">
        {packages.map((x, i) => (
          <Chip
            key={x.key}
            label={x.name.trim() || words.unnamed(i + 1)}
            selected={x.key === p.key}
            onPress={() => setOpenKey(x.key)}
            testID={`${testID}-tab-${i}`}
          />
        ))}
        {packages.length < SERVICE_PACKAGES_MAX ? (
          <Button
            label={words.add}
            size="sm"
            variant="secondary"
            onPress={add}
            testID={`${testID}-add`}
          />
        ) : null}
      </View>

      <Card className="gap-5" testID={`${testID}-form`}>
        <Input
          label={words.name}
          value={p.name}
          onChangeText={(name) => set({ name })}
          error={errors.name}
          testID={`${testID}-name`}
        />
        <Input
          label={words.price}
          prefix="₦"
          placeholder="15000"
          keyboardType="decimal-pad"
          value={p.priceText}
          onChangeText={(t) => set({ priceText: t.replace(/[^\d.,]/g, '') })}
          error={p.priceText ? errors.price : undefined}
          testID={`${testID}-price`}
        />
        <View className="-mt-3 min-h-12 flex-row items-center gap-2">
          <Text className="text-body-sm text-text-muted">{words.receive}</Text>
          {receives ? (
            <PriceText amountKobo={receives.amountKobo} testID={`${testID}-receive`} />
          ) : (
            <Text className="text-body-sm text-text-muted">—</Text>
          )}
          <InfoButton explainer="fee" testID={`${testID}-fee-info`} />
        </View>
        <Input
          label={words.days}
          keyboardType="number-pad"
          value={p.daysText}
          onChangeText={(t) => set({ daysText: t.replace(/\D/g, '').slice(0, 2) })}
          error={errors.days}
          helper={words.daysHelper(SERVICE_DELIVERY_DAYS_MIN, SERVICE_DELIVERY_DAYS_MAX)}
          testID={`${testID}-days`}
        />
        <View className="gap-2">
          <View className="flex-row items-center">
            <Text className="flex-1 font-display text-label uppercase text-text-muted">
              {words.revisions}
            </Text>
            <InfoButton explainer="service_revisions" testID={`${testID}-revisions-info`} />
          </View>
          <View
            className="flex-row flex-wrap gap-2"
            accessibilityRole="radiogroup"
            accessibilityLabel={words.revisions}>
            {REVISIONS.map((n) => (
              <Chip
                key={n}
                label={String(n)}
                selected={p.revisions === n}
                onPress={() => set({ revisions: n })}
                testID={`${testID}-revisions-${n}`}
              />
            ))}
          </View>
        </View>
        <Input
          label={words.includes}
          placeholder={words.includesPlaceholder}
          multiline
          textAlignVertical="top"
          value={p.includesText}
          onChangeText={(includesText) => set({ includesText })}
          error={errors.includes}
          helper={words.includesHelper(SERVICE_INCLUDES_MAX)}
          testID={`${testID}-includes`}
        />
        {p.retainer || (retainers && !packages.some((x) => x.retainer)) ? (
          <View className="gap-1">
            <SwitchRow
              label={words.retainer}
              value={p.retainer}
              onChange={(retainer) => set({ retainer })}
              testID={`${testID}-retainer`}
            />
            <Text className="text-body-sm text-text-muted">{words.retainerBody}</Text>
          </View>
        ) : null}
        {packages.length > 1 ? (
          <Button
            label={words.remove}
            size="sm"
            variant="ghost"
            onPress={remove}
            className="self-start"
            testID={`${testID}-remove`}
          />
        ) : null}
      </Card>
    </View>
  );
}
