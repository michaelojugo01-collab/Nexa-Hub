import type { ServiceFormat } from '@nexa/api-contract';
import { PRODUCT_MIN_PRICE_KOBO } from '@nexa/api-contract';
import { formatKobo, parseNairaToKobo } from '@nexa/ui';
import { View } from 'react-native';

import { Button, Card, IconButton, Input, SegmentedControl, Text } from '@/components';
import { FeeLine } from '@/features/products/FeeLine';
import { useProductPricing } from '@/features/products/use-product-types';

import { campusCopy } from './copy';
import {
  emptyPackage,
  packageProblems,
  PACKAGES_MAX,
  type PackageField,
  type PackageForm,
  type ServiceForm,
} from './service-form';

const copy = campusCopy.service;
const FORMATS: ServiceFormat[] = ['in_person', 'online', 'either'];

/** Campus services (R7): where it happens, and 1 to 3 packages. Saved like any other field. */
export function ServicePackagesStep({
  value,
  onChange,
}: {
  value: ServiceForm;
  onChange: (value: ServiceForm) => void;
}) {
  const setPackage = (key: string, patch: Partial<PackageForm>) =>
    onChange({
      ...value,
      packages: value.packages.map((p) => (p.key === key ? { ...p, ...patch } : p)),
    });
  return (
    <View className="gap-5" testID="step-packages">
      <View className="gap-2">
        <Text className="font-display text-label uppercase text-text-muted">{copy.format}</Text>
        <SegmentedControl
          options={FORMATS.map((f) => ({ value: f, label: copy.formats[f] }))}
          value={value.format}
          onChange={(format) => onChange({ ...value, format })}
          accessibilityLabel={copy.format}
          testID="service-format"
        />
      </View>
      <Text className="text-body-sm text-text-muted">{copy.intro}</Text>
      {value.packages.map((p, i) => (
        <PackageCard
          key={p.key}
          pkg={p}
          number={i + 1}
          onChange={(patch) => setPackage(p.key, patch)}
          onRemove={
            value.packages.length > 1
              ? () =>
                  onChange({ ...value, packages: value.packages.filter((x) => x.key !== p.key) })
              : undefined
          }
        />
      ))}
      {value.packages.length < PACKAGES_MAX ? (
        <Button
          label={copy.add}
          variant="secondary"
          onPress={() => onChange({ ...value, packages: [...value.packages, emptyPackage()] })}
          testID="service-add-package"
        />
      ) : null}
    </View>
  );
}

function PackageCard({
  pkg,
  number,
  onChange,
  onRemove,
}: {
  pkg: PackageForm;
  number: number;
  onChange: (patch: Partial<PackageForm>) => void;
  onRemove?: () => void;
}) {
  const minKobo = useProductPricing().data?.minPrice.amountKobo ?? PRODUCT_MIN_PRICE_KOBO;
  const testID = `package-${number}`;
  const problems = packageProblems(pkg);
  // A field that hasn't been filled in yet isn't wrong yet.
  const wrong = (field: PackageField, text: string) => {
    const problem = text.trim() ? problems[field] : undefined;
    return problem ? problem.charAt(0).toUpperCase() + problem.slice(1) : undefined;
  };
  return (
    <Card className="gap-4" testID={testID}>
      <View className="min-h-12 flex-row items-center justify-between">
        <Text accessibilityRole="header" className="font-display text-subheading text-text">
          {copy.package(number)}
        </Text>
        {onRemove ? (
          <IconButton
            icon="trash-outline"
            accessibilityLabel={copy.remove(number)}
            onPress={onRemove}
            className="-mr-3"
            testID={`${testID}-remove`}
          />
        ) : null}
      </View>
      <Input
        label={copy.name}
        placeholder={copy.namePlaceholder}
        value={pkg.name}
        onChangeText={(name) => onChange({ name })}
        maxLength={40}
        error={wrong('name', pkg.name)}
        testID={`${testID}-name`}
      />
      <View className="gap-1">
        <Input
          label={copy.price}
          prefix="₦"
          placeholder="3000"
          keyboardType="decimal-pad"
          value={pkg.priceText}
          onChangeText={(t) => onChange({ priceText: t.replace(/[^\d.,]/g, '') })}
          error={wrong('price', pkg.priceText)}
          helper={copy.minimum(formatKobo(minKobo))}
          testID={`${testID}-price`}
        />
        <FeeLine
          priceKobo={problems.price ? null : parseNairaToKobo(pkg.priceText)}
          suffix="per booking"
        />
      </View>
      <Input
        label={copy.includes}
        placeholder={copy.includesPlaceholder}
        multiline
        textAlignVertical="top"
        value={pkg.includesText}
        onChangeText={(includesText) => onChange({ includesText })}
        error={wrong('includes', pkg.includesText)}
        helper={copy.includesHelp}
        testID={`${testID}-includes`}
      />
      <Input
        label={copy.days}
        placeholder="2"
        keyboardType="number-pad"
        value={pkg.daysText}
        onChangeText={(t) => onChange({ daysText: t.replace(/\D/g, '').slice(0, 2) })}
        error={wrong('days', pkg.daysText)}
        helper={copy.daysHelp}
        testID={`${testID}-days`}
      />
    </Card>
  );
}
