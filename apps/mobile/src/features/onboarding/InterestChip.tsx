import { Chip } from '@/components';

type InterestChipProps = {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
};

/** A pick-several chip (interests, categories, tags): the shared Chip as a checkbox. */
export function InterestChip({ label, selected, disabled, onPress, testID }: InterestChipProps) {
  return (
    <Chip
      label={label}
      selected={selected}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="checkbox"
      testID={testID}
    />
  );
}
