import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { IconButton, Text } from '@/components';
import { cn } from '@/lib/cn';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** Today in Lagos as YYYY-MM-DD. */
export const lagosToday = (now = new Date()) =>
  now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });

/**
 * One month with arrows (in-house: no date-picker library). Days are YYYY-MM-DD. `min` and `max`
 * only grey out days that make no sense; the server checks the rest.
 */
export function MonthCalendar({
  opensOn,
  min,
  max,
  isSelected,
  isInside,
  onPick,
}: {
  /** The month it opens on. */
  opensOn: string;
  min?: string;
  max?: string;
  isSelected: (date: string) => boolean;
  /** Between the two ends of a range. */
  isInside?: (date: string) => boolean;
  onPick: (date: string) => void;
}) {
  const [year, setYear] = useState(Number(opensOn.slice(0, 4)));
  const [month, setMonth] = useState(Number(opensOn.slice(5, 7)) - 1);

  const first = new Date(Date.UTC(year, month, 1));
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const blanks = (first.getUTCDay() + 6) % 7;
  const cells: (number | null)[] = [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const title = first.toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const shift = (delta: number) => {
    const d = new Date(Date.UTC(year, month + delta, 1));
    setYear(d.getUTCFullYear());
    setMonth(d.getUTCMonth());
  };

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <IconButton
          icon="chevron-back"
          onPress={() => shift(-1)}
          disabled={!!min && iso(year, month, 1) <= min}
          accessibilityLabel="Previous month"
          testID="calendar-prev"
        />
        <Text variant="label" className="text-text" testID="calendar-title">
          {title}
        </Text>
        <IconButton
          icon="chevron-forward"
          onPress={() => shift(1)}
          disabled={!!max && iso(year, month, days) >= max}
          accessibilityLabel="Next month"
          testID="calendar-next"
        />
      </View>
      <View className="flex-row">
        {WEEKDAYS.map((w, i) => (
          <Text key={i} className="flex-1 text-center text-caption text-text-muted">
            {w}
          </Text>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} className="flex-row">
          {week.map((d, i) => {
            if (d === null) return <View key={`b${i}`} className="h-10 flex-1" />;
            const date = iso(year, month, d);
            const off = (!!max && date > max) || (!!min && date < min);
            const selected = isSelected(date);
            return (
              <Pressable
                key={date}
                onPress={() => onPick(date)}
                disabled={off}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: off }}
                accessibilityLabel={date}
                testID={`calendar-day-${date}`}
                className={cn(
                  'h-10 flex-1 items-center justify-center rounded-md',
                  selected ? 'bg-primary' : isInside?.(date) ? 'bg-surface-muted' : '',
                  off && 'opacity-30',
                )}>
                <Text className={cn('text-body-sm', selected ? 'text-text-inverse' : 'text-text')}>
                  {d}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
