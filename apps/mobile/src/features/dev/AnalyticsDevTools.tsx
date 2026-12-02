import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card } from '@/components';
import { mockAnalytics } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { flushEvents, queuedEvents } from '@/lib/events/queue';
import { useMockControl } from '@/mocks/mock-control';

import { Toggle } from './Toggle';

/** F11: the "data processing" state, and the behaviour events the mock received. */
export function AnalyticsDevTools() {
  const control = useMockControl();
  const [log, setLog] = useState(() => mockAnalytics?.recentEvents() ?? []);
  return (
    <Card flush className="px-4" testID="dev-analytics-tools">
      <Text className="pt-3 text-sm font-semibold text-text">Seller analytics (F11)</Text>
      <Toggle
        title="Analytics processing"
        subtitle="Analytics answers DATA_NOT_READY (figures still being prepared)"
        value={control.analyticsProcessing}
        onChange={(v) => {
          control.set({ analyticsProcessing: v });
          void queryClient.invalidateQueries({ queryKey: queryKeys.analytics });
        }}
        testID="dev-analytics-processing"
      />
      <View className="gap-2 py-3">
        <Button
          label={`Send waiting events now (${queuedEvents().length})`}
          variant="secondary"
          size="sm"
          onPress={async () => {
            await flushEvents();
            setLog(mockAnalytics?.recentEvents() ?? []);
          }}
          testID="dev-events-flush"
        />
        {log.slice(0, 8).map((e, i) => (
          <Text key={i} className="text-xs text-text-muted">
            {new Date(e.at).toLocaleTimeString('en-GB')} {e.type}
            {e.accepted ? '' : ` · dropped (${e.reason})`}
          </Text>
        ))}
      </View>
    </Card>
  );
}
