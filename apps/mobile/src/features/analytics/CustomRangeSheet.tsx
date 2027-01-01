import { useState } from 'react';
import { View } from 'react-native';

import { Button, Sheet, Text } from '@/components';
import { lagosToday, MonthCalendar } from '@/features/common/MonthCalendar';

import { useAnalyticsRange } from './range-store';

/**
 * A small month calendar for a custom range (in-house: no date-picker library). Tap the
 * first day, then the last; future days can't be chosen. The server checks the rest
 * (up to 2 years: RANGE_TOO_LARGE) and the screen shows its message.
 */
export function CustomRangeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const setCustom = useAnalyticsRange((s) => s.setCustom);
  const today = lagosToday();
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);

  const pick = (date: string) => {
    if (!from || to || date < from) {
      setFrom(date);
      setTo(null);
    } else setTo(date);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Choose dates" testID="analytics-custom-sheet">
      <View className="gap-3">
        <MonthCalendar
          opensOn={today}
          max={today}
          isSelected={(date) => date === from || date === to}
          isInside={(date) => !!from && !!to && date > from && date < to}
          onPick={pick}
        />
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
