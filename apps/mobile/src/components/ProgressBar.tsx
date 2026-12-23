import { View } from 'react-native';

import { cn } from '@/lib/cn';

type ProgressBarProps = {
  /** 0 to 100, as the server (or the upload) gives it. */
  percent: number;
  /** A second part right after the first, in a lighter colour (e.g. kept for approved posts). */
  secondPercent?: number;
  /** What screen readers say. Leave out when the words next to the bar already say it. */
  label?: string;
  tone?: 'primary' | 'warning';
  /** `sm`: under a picture. */
  size?: 'sm' | 'md';
  testID?: string;
};

/** The one progress bar. Steps of a flow use `StepProgress`. */
export function ProgressBar({
  percent,
  secondPercent,
  label,
  tone = 'primary',
  size = 'md',
  testID,
}: ProgressBarProps) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      className={cn(
        'w-full flex-row overflow-hidden rounded-full bg-surface-muted',
        size === 'sm' ? 'h-1' : 'h-2',
      )}
      testID={testID}>
      <View
        className={cn('h-full', tone === 'warning' ? 'bg-warning' : 'bg-primary')}
        style={{ width: `${percent}%` }}
        testID={testID ? `${testID}-fill` : undefined}
      />
      {secondPercent !== undefined ? (
        <View className="h-full bg-border-strong" style={{ width: `${secondPercent}%` }} />
      ) : null}
    </View>
  );
}
