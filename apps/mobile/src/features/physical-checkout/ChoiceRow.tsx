import { Pressable, View } from 'react-native';
import type { ReactNode } from 'react';

import { SelectionMark, Text } from '@/components';
import { cn } from '@/lib/cn';

/**
 * One radio row (an address or a delivery option). A disabled row still shows its words and
 * the server's reason, so the buyer knows why it can't be picked.
 */
export function ChoiceRow({
  title,
  detail,
  right,
  note,
  selected,
  disabled = false,
  onPress,
  testID,
}: {
  title: string;
  detail?: string | null;
  right?: ReactNode;
  /** Shown under the row, e.g. why it isn't available. */
  note?: string | null;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={[title, detail, note].filter(Boolean).join(', ')}
      testID={testID}
      className={cn(
        'min-h-12 flex-row items-center gap-3 rounded-md border px-3 py-3',
        selected ? 'border-text' : 'border-border',
        disabled && 'opacity-60',
      )}>
      <SelectionMark kind="radio" selected={selected} disabled={disabled} />
      <View className="flex-1 gap-0.5">
        <Text className="text-body text-text">{title}</Text>
        {detail ? <Text className="text-body-sm text-text-muted">{detail}</Text> : null}
        {note ? (
          <Text className="text-caption text-text-muted" testID={`${testID}-note`}>
            {note}
          </Text>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}
