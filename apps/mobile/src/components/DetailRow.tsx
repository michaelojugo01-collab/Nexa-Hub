import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Button } from './Button';
import { Text } from './Text';

/** One line of a summary: the label on the left, its value (an amount, a date) on the right. */
export function DetailRow({
  label,
  strong = false,
  children,
  testID,
}: {
  label: string;
  /** The line that matters most, like the total. */
  strong?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View className="flex-row items-center justify-between gap-3" testID={testID}>
      <Text
        className={
          strong
            ? 'flex-1 font-display text-subheading text-text'
            : 'flex-1 text-body-sm text-text-muted'
        }>
        {label}
      </Text>
      <View className="shrink items-end">{children}</View>
    </View>
  );
}

/** One part of a "check before you publish" step: what was entered, with Edit. */
export function EditRow({
  label,
  value,
  children,
  editLabel,
  onEdit,
  testID,
}: {
  label: string;
  value?: string;
  /** Instead of `value`, for anything that isn't one piece of text. */
  children?: ReactNode;
  editLabel: string;
  onEdit: () => void;
  testID: string;
}) {
  return (
    <View className="gap-1 border-b border-border pb-3" testID={testID}>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 font-display text-label uppercase text-text-muted">{label}</Text>
        <Button
          label={editLabel}
          size="sm"
          variant="ghost"
          onPress={onEdit}
          accessibilityLabel={`${editLabel} ${label}`}
          className="-mr-4"
          testID={`${testID}-edit`}
        />
      </View>
      {value !== undefined ? <Text className="text-body text-text">{value}</Text> : children}
    </View>
  );
}
