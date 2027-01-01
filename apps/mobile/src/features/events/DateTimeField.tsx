import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Button, ChipRow, Sheet, Text } from '@/components';
import { lagosToday, MonthCalendar } from '@/features/common/MonthCalendar';
import { cn } from '@/lib/cn';

import { ownerCopy } from './owner-copy';

/** Lagos is one hour ahead of UTC all year. Event times are always Nigerian times. */
const LAGOS = { timeZone: 'Africa/Lagos' } as const;
const words = ownerCopy.editor;

const pad = (n: number) => String(n).padStart(2, '0');
const hourName = (h: number) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
const HOURS = Array.from({ length: 24 }, (_, h) => ({ key: pad(h), label: hourName(h) }));
const MINUTES = ['00', '15', '30', '45'].map((key) => ({ key, label: `:${key}` }));

/** "Sat 30 Jan 2027, 7:00 pm", in Nigerian time whatever the phone's zone is. */
export function dateTimeLabel(iso: string) {
  const date = new Date(iso);
  const day = date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...LAGOS,
  });
  const [h = '0', m = '00'] = lagosTime(iso).split(':');
  return `${day}, ${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? 'am' : 'pm'}`;
}
const lagosTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...LAGOS });

/** A day and a time, chosen in a sheet. The value is an ISO date; the server checks it. */
export function DateTimeField({
  label,
  value,
  opensAt = '18:00',
  near,
  onChange,
  clearable = false,
  error,
  testID,
}: {
  label: string;
  value: string | null;
  /** The time it opens on when nothing is chosen yet. */
  opensAt?: string;
  /** Another moment to open near (the start, for an end). */
  near?: string | null;
  onChange: (iso: string | null) => void;
  clearable?: boolean;
  error?: string;
  testID: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View className="gap-1">
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value ? dateTimeLabel(value) : words.place.choose}`}
        className={cn(
          'min-h-12 justify-center gap-0.5 rounded-md border bg-surface px-4 py-3',
          error ? 'border-error' : 'border-border',
        )}
        testID={testID}>
        <Text className="text-caption text-text-muted">{label}</Text>
        <Text className={cn('text-body', value ? 'text-text' : 'text-text-muted')}>
          {value ? dateTimeLabel(value) : words.place.choose}
        </Text>
      </Pressable>
      {error ? (
        <Text className="text-caption text-error" testID={`${testID}-error`}>
          {error}
        </Text>
      ) : null}
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={label}
        snapPoints={[0.85]}
        testID={`${testID}-sheet`}>
        {open ? (
          <Picker
            start={value ?? near ?? null}
            time={value ? lagosTime(value) : opensAt}
            clearable={clearable && !!value}
            onDone={(next) => {
              setOpen(false);
              onChange(next);
            }}
            testID={testID}
          />
        ) : null}
      </Sheet>
    </View>
  );
}

function Picker({
  start,
  time,
  clearable,
  onDone,
  testID,
}: {
  start: string | null;
  time: string;
  clearable: boolean;
  onDone: (iso: string | null) => void;
  testID: string;
}) {
  const today = lagosToday();
  const [date, setDate] = useState(start ? lagosToday(new Date(start)) : null);
  const [hour, setHour] = useState(time.slice(0, 2));
  const [minute, setMinute] = useState(time.slice(3, 5));
  const minutes = MINUTES.some((m) => m.key === minute)
    ? MINUTES
    : [...MINUTES, { key: minute, label: `:${minute}` }];
  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <View className="gap-4 pb-2">
        <MonthCalendar
          opensOn={date ?? today}
          min={today}
          isSelected={(d) => d === date}
          onPick={setDate}
        />
        <ChipRow
          label={`${words.place.lagos}, hour`}
          options={HOURS}
          value={hour}
          onChange={setHour}
          className="-mx-5 grow-0"
          testID={`${testID}-hour`}
        />
        <ChipRow
          label={`${words.place.lagos}, minutes`}
          options={minutes}
          value={minute}
          onChange={setMinute}
          className="-mx-5 grow-0"
          testID={`${testID}-minute`}
        />
        <Text className="text-caption text-text-muted">{words.place.lagos}</Text>
        <Button
          label={words.tickets.done}
          fullWidth
          disabled={!date}
          onPress={() => onDone(new Date(`${date}T${hour}:${minute}:00+01:00`).toISOString())}
          testID={`${testID}-done`}
        />
        {clearable ? (
          <Button
            label={words.remove}
            variant="ghost"
            fullWidth
            onPress={() => onDone(null)}
            testID={`${testID}-clear`}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}
