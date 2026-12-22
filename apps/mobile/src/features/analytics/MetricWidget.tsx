import Ionicons from '@expo/vector-icons/Ionicons';
import type { MetricDef, MetricError, MetricValue } from '@nexa/api-contract';
import { Pressable, View } from 'react-native';

import { Badge, Skeleton, Text } from '@/components';
import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { Sparkline } from './charts/Sparkline';
import { formatValue, isEstimated, speakValue } from './format';

type Props = {
  def: MetricDef;
  value?: MetricValue;
  error?: MetricError | null;
  loading?: boolean;
  hidden: boolean;
  onPress?: () => void;
  /** Edit mode controls. */
  editing?: {
    first: boolean;
    last: boolean;
    onUp: () => void;
    onDown: () => void;
    onRemove: () => void;
  };
  testID: string;
};

/**
 * One dashboard widget: the server's value, its change label (coloured by the server's
 * good/bad), and a sparkline. Estimated metrics say so. One widget's error stays here.
 */
export function MetricWidget({
  def,
  value,
  error,
  loading,
  hidden,
  onPress,
  editing,
  testID,
}: Props) {
  const { colors } = useTheme();
  const change = value?.change ?? null;
  const tone = change?.good === true ? 'good' : change?.good === false ? 'bad' : 'neutral';
  const label = value
    ? `${def.name}: ${speakValue(value.value, def.unit, hidden)}${value.label ? `, ${value.label}` : ''}${change ? `, ${change.label}` : ''}${isEstimated(def) ? ', estimated' : ''}`
    : def.name;
  return (
    <Pressable
      onPress={editing ? undefined : onPress}
      disabled={!onPress || !!editing}
      accessibilityRole={editing ? undefined : 'button'}
      accessibilityLabel={label}
      testID={testID}
      className="min-h-40 justify-between gap-2 rounded-lg border border-border bg-surface p-3 active:opacity-80">
      <View className="gap-1">
        <Text className="font-display text-overline uppercase text-text-muted" numberOfLines={2}>
          {def.name}
        </Text>
        {isEstimated(def) ? (
          <Badge label="Estimated" className="self-start" testID={`${testID}-estimated`} />
        ) : null}
        {loading && !value ? (
          <Skeleton className="h-7 w-24" />
        ) : error ? (
          <Text className="text-xs text-error" testID={`${testID}-error`}>
            {error.message}
          </Text>
        ) : value ? (
          <Text
            className="text-xl font-display text-text"
            numberOfLines={1}
            adjustsFontSizeToFit
            testID={`${testID}-value`}>
            {formatValue(value.value, def.unit, hidden)}
          </Text>
        ) : (
          <Text className="text-xs text-text-subtle">No data</Text>
        )}
        {value?.label && !error ? (
          <Text className="text-caption text-text" numberOfLines={2} testID={`${testID}-label`}>
            {value.label}
          </Text>
        ) : null}
        {change ? (
          <Text
            className={cn(
              'text-caption',
              tone === 'good' ? 'text-success' : tone === 'bad' ? 'text-error' : 'text-text-muted',
            )}
            numberOfLines={2}
            testID={`${testID}-change`}>
            {change.direction === 'up' ? '▲ ' : change.direction === 'down' ? '▼ ' : ''}
            {change.label}
          </Text>
        ) : null}
      </View>
      {editing ? (
        <View className="flex-row justify-between">
          <IconButton
            icon="arrow-up"
            label={`Move ${def.name} up`}
            disabled={editing.first}
            onPress={editing.onUp}
            testID={`${testID}-up`}
            color={colors.text}
          />
          <IconButton
            icon="arrow-down"
            label={`Move ${def.name} down`}
            disabled={editing.last}
            onPress={editing.onDown}
            testID={`${testID}-down`}
            color={colors.text}
          />
          <IconButton
            icon="trash-outline"
            label={`Remove ${def.name}`}
            onPress={editing.onRemove}
            testID={`${testID}-remove`}
            color={colors.error}
          />
        </View>
      ) : value && value.sparkline.length > 1 ? (
        <Sparkline values={value.sparkline} tone={tone} testID={`${testID}-spark`} />
      ) : null}
    </Pressable>
  );
}

function IconButton({
  icon,
  label,
  onPress,
  disabled,
  color,
  testID,
}: {
  icon: 'arrow-up' | 'arrow-down' | 'trash-outline';
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color: string;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={8}
      testID={testID}
      className={cn(
        'h-10 w-10 items-center justify-center rounded-full bg-surface-muted',
        disabled && 'opacity-40',
      )}>
      <Ionicons name={icon} size={18} color={color} />
    </Pressable>
  );
}

export function WidgetSkeleton({ testID }: { testID?: string }) {
  return (
    <View className="h-40 gap-2 rounded-lg border border-border bg-surface p-3" testID={testID}>
      <Skeleton className="h-3 w-20" />
      <Skeleton className="h-7 w-24" />
      <Skeleton className="h-3 w-28" />
    </View>
  );
}
