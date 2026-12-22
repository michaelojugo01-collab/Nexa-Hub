import type { RatingSummary } from '@nexa/api-contract';
import { View } from 'react-native';

import { Text } from '@/components';
import { InfoButton } from '@/features/guidance/InfoButton';

import { copy } from './copy';

/**
 * The server's cached summary: its headline and five bars. Bar widths are the server's
 * `share` (0–100) used as a percentage width; the app adds, divides and rounds nothing.
 */
export function RatingSummaryView({
  summary,
  testID = 'rating-summary',
}: {
  summary: RatingSummary;
  testID?: string;
}) {
  return (
    <View className="gap-3" testID={testID}>
      <View className="flex-row items-center justify-between">
        <Text
          className={
            summary.average !== null
              ? 'flex-1 font-display text-subheading text-text'
              : 'flex-1 text-body-sm text-text-muted'
          }
          testID={`${testID}-headline`}>
          {summary.headline}
        </Text>
        <InfoButton explainer="reviews" testID={`${testID}-info`} />
      </View>
      {summary.minimumReached ? (
        <View className="gap-1.5" testID={`${testID}-bars`}>
          {summary.distribution.map((row) => (
            <View
              key={row.stars}
              className="flex-row items-center gap-2"
              accessible
              accessibilityLabel={copy.summary.bar(row.stars, row.count)}
              testID={`${testID}-bar-${row.stars}`}>
              <Text className="w-6 text-caption text-text-muted">{row.stars}★</Text>
              <View className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
                <View
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${row.share}%` }}
                />
              </View>
              <Text className="w-10 text-right text-caption text-text-muted">
                {row.count.toLocaleString('en-NG')}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
