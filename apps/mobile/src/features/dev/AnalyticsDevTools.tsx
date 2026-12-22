import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { resetAttribution, useAttributionStore } from '@/features/attribution/attribution-store';
import { mockAnalytics } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { flushEvents, queuedEvents } from '@/lib/events/queue';
import { useMockControl } from '@/mocks/mock-control';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';
import { Toggle } from './Toggle';

/** F11: the "data processing" state and the events the mock received. R6: its flag, the kept link. */
export function AnalyticsDevTools() {
  const control = useMockControl();
  const kept = useAttributionStore((st) => st.kept);
  const [log, setLog] = useState(() => mockAnalytics?.recentEvents() ?? []);
  return (
    <Card flush className="px-4" testID="dev-analytics-tools">
      <Text className="pt-3 text-sm font-display text-text">Seller analytics (F11)</Text>
      <FlagToggle
        flag="vendorAnalytics"
        title="Flag: vendorAnalytics"
        subtitle="R6: physical sections, revenue by source, tracking links (needs physicalOrders)"
      />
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
        <Text className="text-xs text-text-muted" testID="dev-kept-link">
          {kept ? `Saved link: ${kept.tag.linkCode ?? kept.tag.source}` : 'Saved link: none'}
        </Text>
        <Button
          label="Forget the saved link"
          variant="secondary"
          size="sm"
          onPress={async () => {
            await resetAttribution();
            toast.show('Saved link forgotten', 'success');
          }}
          testID="dev-forget-link"
        />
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
