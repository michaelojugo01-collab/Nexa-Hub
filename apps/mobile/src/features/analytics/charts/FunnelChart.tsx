import type { AnalyticsFunnel } from '@nexa/api-contract';
import { Text, View } from 'react-native';

import { Badge } from '@/components';
import { cn } from '@/lib/cn';

import { formatValue } from '../format';
import { ChartFrame, ChartTable } from './ChartFrame';

/**
 * Views → buy taps → checkouts → paid. Each bar's length is the server's `percentOfTop`;
 * the rate under each step is the server's `rateFromPrevious`. The step after which most
 * people leave (`biggestDropOff`) is marked. Estimated (behaviour events).
 */
export function FunnelChart({ funnel, testID }: { funnel: AnalyticsFunnel; testID: string }) {
  const summary = funnel.steps.map((s) => `${s.label} ${formatValue(s.value, 'count')}`).join(', ');
  const table = (
    <ChartTable
      testID={`${testID}-table`}
      headers={['Step', 'People', 'From previous']}
      rows={funnel.steps.map((s) => ({
        key: s.key,
        label: s.label,
        values: [
          formatValue(s.value, 'count'),
          s.rateFromPrevious === null ? '–' : formatValue(s.rateFromPrevious, 'percent'),
        ],
      }))}
    />
  );
  return (
    <View className="gap-2" testID={testID}>
      {funnel.estimated ? (
        <Badge label="Estimated" className="self-start" testID={`${testID}-estimated`} />
      ) : null}
      <ChartFrame
        summary={`Conversion funnel: ${summary}.`}
        table={table}
        needsWidth={false}
        testID={`${testID}-frame`}>
        {() => (
          <View className="gap-3">
            {funnel.steps.map((s) => {
              const worst = funnel.biggestDropOff === s.key;
              return (
                <View key={s.key} className="gap-1" testID={`${testID}-step-${s.key}`}>
                  <View className="flex-row justify-between gap-2">
                    <Text className="flex-1 text-sm text-text">{s.label}</Text>
                    <Text className="text-sm font-semibold text-text">
                      {formatValue(s.value, 'count')}
                    </Text>
                  </View>
                  <View className="h-3 overflow-hidden rounded-full bg-surface-muted">
                    <View
                      className="h-3 rounded-full bg-primary"
                      style={{ width: `${s.percentOfTop}%` }}
                    />
                  </View>
                  {s.rateFromPrevious !== null ? (
                    <Text
                      className={cn('text-xs', worst ? 'text-error' : 'text-text-muted')}
                      testID={worst ? `${testID}-worst` : undefined}>
                      {formatValue(s.rateFromPrevious, 'percent')} of the step before
                      {worst ? ' · most people leave here' : ''}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </ChartFrame>
    </View>
  );
}
