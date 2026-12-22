import type { AmbassadorPeriod } from '@nexa/api-contract';
import { View } from 'react-native';

import { Badge, Card, Text } from '@/components';
import { Amount } from '@/features/earnings/Amount';

import { copy, periodChip } from './copy';

/** One ambassador month: counts, the server's progress, base, bonus and total. */
export function PeriodCard({
  period: p,
  current = false,
}: {
  period: AmbassadorPeriod;
  current?: boolean;
}) {
  return (
    <Card className="gap-4" testID="ambassador-period">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text variant="heading" accessibilityRole="header">
          {p.label}
        </Text>
        <Badge
          label={p.statusLabel}
          variant={periodChip[p.status]}
          testID="ambassador-period-status"
        />
      </View>

      <View className="gap-2">
        {/* The bar's fill is the server's progressPercent, as is. */}
        <View
          className="h-2 overflow-hidden rounded-full bg-surface-muted"
          accessibilityRole="progressbar"
          accessibilityLabel={p.progressLabel}
          accessibilityValue={{ min: 0, max: 100, now: p.progressPercent }}
          testID="ambassador-progress">
          <View className="h-2 bg-primary" style={{ width: `${p.progressPercent}%` }} />
        </View>
        <Text className="text-body-sm text-text-muted" testID="ambassador-progress-label">
          {p.progressLabel}
        </Text>
      </View>

      <View className="flex-row">
        <Count label={copy.ambassador.signups} value={p.signups} testID="ambassador-signups" />
        <Count
          label={copy.ambassador.verified}
          value={p.verifiedSignups}
          testID="ambassador-verified"
        />
      </View>

      <View className="gap-3 border-t border-border pt-4">
        <Line label={copy.ambassador.base}>
          <Amount value={p.base} testID="ambassador-base" />
        </Line>
        <Line
          label={copy.ambassador.bonus}
          detail={
            <View className="flex-row items-baseline gap-1">
              <Amount value={p.bonusPerVerified} size="sm" tone="muted" />
              <Text className="text-caption text-text-muted">{copy.ambassador.each}</Text>
            </View>
          }>
          <Amount value={p.bonus} testID="ambassador-bonus" />
        </Line>
        <Line label={current ? copy.ambassador.total : copy.ambassador.monthTotal}>
          <Amount value={p.total} size="lg" testID="ambassador-total" />
        </Line>
      </View>

      {p.note ? (
        <Text className="text-body-sm text-text" testID="ambassador-period-note">
          {p.note}
        </Text>
      ) : null}
    </Card>
  );
}

function Count({ label, value, testID }: { label: string; value: number; testID: string }) {
  return (
    <View className="flex-1 gap-1" accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="overline" className="text-text-muted">
        {label}
      </Text>
      <Text className="font-display text-title text-text" testID={testID}>
        {value}
      </Text>
    </View>
  );
}

function Line({
  label,
  detail,
  children,
}: {
  label: string;
  detail?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <View className="flex-1">
        <Text className="text-body text-text">{label}</Text>
        {detail}
      </View>
      {children}
    </View>
  );
}
