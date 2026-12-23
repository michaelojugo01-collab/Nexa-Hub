import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Input, Screen, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { ItemHeader } from '@/features/library/ItemHeader';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { dayRangeWords } from '@/lib/dates';

import { copy } from './copy';
import { downloadStatement, shareStatement } from './statement-file';

type Preset = 'this_month' | 'last_month' | 'custom';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Calendar dates for the presets (dates, not money). */
function presetRange(preset: Exclude<Preset, 'custom'>, today = new Date()) {
  const y = today.getFullYear();
  const m = today.getMonth();
  const first = new Date(
    Date.UTC(
      preset === 'this_month' ? y : m === 0 ? y - 1 : y,
      preset === 'this_month' ? m : (m + 11) % 12,
      1,
    ),
  );
  const last =
    preset === 'this_month'
      ? new Date(Date.UTC(y, m, today.getDate()))
      : new Date(Date.UTC(y, m, 0));
  return { from: ymd(first), to: ymd(last) };
}

/** /seller/statement — a date range and a format, then the OS share sheet. */
export function StatementScreen() {
  const [preset, setPreset] = useState<Preset>('this_month');
  const [format, setFormat] = useState<'pdf' | 'csv'>('pdf');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const range = preset === 'custom' ? { from, to } : presetRange(preset);
  const valid = DATE.test(range.from) && DATE.test(range.to) && range.from <= range.to;

  const get = useMutation({
    mutationFn: async () => {
      const file = await api.createStatement({ ...range, format });
      const uri = await downloadStatement(file);
      await shareStatement(uri, file);
      return file;
    },
  });

  const chip = (selected: boolean) =>
    selected
      ? 'rounded-full bg-primary px-5 min-h-12 justify-center'
      : 'rounded-full bg-surface-muted px-5 min-h-12 justify-center';
  const chipText = (selected: boolean) =>
    selected ? 'text-sm text-text-inverse' : 'text-sm text-text';

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll testID="statement-screen">
      <ItemHeader title={copy.statement.title} testID="statement-header" />
      <View className="gap-4 px-5 py-4">
        <Text className="text-sm font-display text-text">{copy.statement.range}</Text>
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
          {(
            [
              ['this_month', copy.statement.thisMonth],
              ['last_month', copy.statement.lastMonth],
              ['custom', copy.statement.custom],
            ] as const
          ).map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => setPreset(key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: preset === key }}
              testID={`statement-range-${key}`}
              className={chip(preset === key)}>
              <Text className={chipText(preset === key)}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {preset === 'custom' ? (
          <View className="gap-3">
            <Input
              label={copy.statement.from}
              value={from}
              onChangeText={setFrom}
              placeholder="2026-11-01"
              testID="statement-from"
            />
            <Input
              label={copy.statement.to}
              value={to}
              onChangeText={setTo}
              placeholder="2026-11-30"
              testID="statement-to"
            />
            {(from || to) && !valid ? (
              <Text className="text-sm text-error" testID="statement-bad-dates">
                {copy.statement.badDates}
              </Text>
            ) : null}
          </View>
        ) : (
          <Text className="text-sm text-text-muted" testID="statement-range-text">
            {dayRangeWords(range.from, range.to)}
          </Text>
        )}
        <Text className="text-sm font-display text-text">{copy.statement.format}</Text>
        <View className="flex-row gap-2" accessibilityRole="radiogroup">
          {(
            [
              ['pdf', copy.statement.pdf],
              ['csv', copy.statement.csv],
            ] as const
          ).map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => setFormat(key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: format === key }}
              testID={`statement-format-${key}`}
              className={chip(format === key)}>
              <Text className={chipText(format === key)}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {get.isError ? (
          <InlineNotice
            tone="error"
            message={isOfflineError(get.error) ? copy.common.offline : errorMessage(get.error)}
            testID="statement-error"
          />
        ) : null}
        <Button
          label={get.isPending ? copy.statement.preparing : copy.statement.get}
          loading={get.isPending}
          disabled={!valid || get.isPending}
          onPress={() => get.mutate()}
          testID="statement-get"
        />
        <Text className="text-xs text-text-muted">{copy.statement.note}</Text>
      </View>
    </Screen>
  );
}
