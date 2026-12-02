import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button, Sheet } from '@/components';
import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';

import { useAnalyticsRange } from './range-store';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
/** Today in Lagos as YYYY-MM-DD. */
export const lagosToday = (now = new Date()) =>
  now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });

/**
 * A small month calendar for a custom range (in-house: no date-picker library). Tap the
 * first day, then the last; future days can't be chosen. The server checks the rest
 * (up to 2 years: RANGE_TOO_LARGE) and the screen shows its message.
 */
export function CustomRangeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const setCustom = useAnalyticsRange((s) => s.setCustom);
  const today = lagosToday();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)) - 1);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);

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
  const pick = (date: string) => {
    if (!from || to || date < from) {
      setFrom(date);
      setTo(null);
    } else setTo(date);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Choose dates" testID="analytics-custom-sheet">
      <View className="gap-3">
        <View className="flex-row items-center justify-between">
          <Pressable
            onPress={() => shift(-1)}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            hitSlop={12}
            testID="calendar-prev">
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
          <Text className="text-base font-semibold text-text" testID="calendar-title">
            {title}
          </Text>
          <Pressable
            onPress={() => shift(1)}
            disabled={iso(year, month, 1) > today}
            accessibilityRole="button"
            accessibilityLabel="Next month"
            hitSlop={12}
            testID="calendar-next">
            <Ionicons name="chevron-forward" size={22} color={colors.text} />
          </Pressable>
        </View>
        <View className="flex-row">
          {WEEKDAYS.map((w, i) => (
            <Text key={i} className="flex-1 text-center text-xs text-text-muted">
              {w}
            </Text>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} className="flex-row">
            {week.map((d, i) => {
              if (d === null) return <View key={`b${i}`} className="h-10 flex-1" />;
              const date = iso(year, month, d);
              const future = date > today;
              const selected = date === from || date === to;
              const inside = !!from && !!to && date > from && date < to;
              return (
                <Pressable
                  key={date}
                  onPress={() => pick(date)}
                  disabled={future}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: future }}
                  accessibilityLabel={date}
                  testID={`calendar-day-${date}`}
                  className={cn(
                    'h-10 flex-1 items-center justify-center rounded-md',
                    selected ? 'bg-primary' : inside ? 'bg-surface-muted' : '',
                    future && 'opacity-30',
                  )}>
                  <Text className={cn('text-sm', selected ? 'text-text-inverse' : 'text-text')}>
                    {d}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
        <Text className="text-sm text-text-muted" testID="calendar-selection">
          {from ? `${from} – ${to ?? 'choose the last day'}` : 'Choose the first day'}
        </Text>
        <Button
          label="Show these dates"
          disabled={!from}
          onPress={() => {
            setCustom(from!, to ?? from!);
            onClose();
          }}
          fullWidth
          testID="calendar-apply"
        />
      </View>
    </Sheet>
  );
}
