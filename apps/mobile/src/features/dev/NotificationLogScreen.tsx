import { NOTIFICATION_CATALOGUE, type NotificationEvent } from '@nexa/api-contract';
import type { DeliveryLogEntry } from '@nexa/mocks';
import { useQuery } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';

import { Badge, Button, Card, EmptyState, Screen } from '@/components';
import { mockNotifications } from '@/lib/api/client';
import { config } from '@/lib/config';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

const reasons: Record<NonNullable<DeliveryLogEntry['reason']>, string> = {
  mandatory: 'always on',
  opted_out: 'opted out',
  not_allowed: 'not a channel for this event',
  flag_off: 'module flag off',
  no_device: 'no device registered',
};

/**
 * Dev → Notification log: for every published event, which channels it went to and which were
 * skipped, and why. Email and SMS are only recorded here (no real sending in mock mode).
 */
/** Dev and mock builds only: production redirects Home (it is also reachable by a link). */
export function NotificationLogScreen() {
  if (!__DEV__ && !config.useMocks) return <Redirect href="/" />;
  return <NotificationLog />;
}

function NotificationLog() {
  const userId = useAuthStore((s) => s.user?.id);
  const log = useQuery({
    queryKey: ['dev', 'notification-log'],
    queryFn: () => mockNotifications!.deliveryLog(),
    enabled: !!mockNotifications,
  });
  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['dev', 'notification-log'] });
    await queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
  }
  if (!mockNotifications) return null;

  const groups = new Map<string, DeliveryLogEntry[]>();
  for (const row of log.data ?? [])
    groups.set(row.publishId, [...(groups.get(row.publishId) ?? []), row]);

  return (
    <Screen padded={false} edges={['bottom']} testID="dev-notification-log">
      <ScrollView contentContainerClassName="gap-3 p-4 pb-10">
        {userId ? (
          <Button
            label="Send every event to me"
            size="sm"
            onPress={async () => {
              for (const event of Object.keys(NOTIFICATION_CATALOGUE) as NotificationEvent[]) {
                await mockNotifications!.publishSample(userId, event);
              }
              await refresh();
              toast.show('Every catalogue event was published', 'success');
            }}
            testID="dev-notification-send-all"
          />
        ) : null}
        <Button
          label="Clear log"
          size="sm"
          variant="ghost"
          onPress={async () => {
            await mockNotifications!.clearLog();
            await refresh();
          }}
          testID="dev-notification-clear"
        />
        {groups.size === 0 ? (
          <EmptyState
            icon="list-outline"
            title="Nothing published yet"
            description="Buy something, make a sale, run a payout or open a refund request."
            testID="dev-notification-log-empty"
          />
        ) : null}
        {[...groups.entries()].map(([id, rows]) => (
          <Card key={id} className="gap-1" testID={`dev-log-${rows[0]!.event}`}>
            <Text className="text-sm font-semibold text-text">
              {rows[0]!.event} → {rows[0]!.userId}
            </Text>
            <Text className="text-xs text-text-muted">
              {rows[0]!.title} — {rows[0]!.body}
            </Text>
            <View className="flex-row flex-wrap gap-1 pt-1">
              {rows.map((r) => (
                <Badge
                  key={r.id}
                  label={`${r.channel}: ${r.result}${r.reason ? ` (${reasons[r.reason]})` : ''}`}
                  variant={r.result === 'sent' ? 'success' : 'neutral'}
                  testID={`dev-log-${r.event}-${r.channel}`}
                />
              ))}
            </View>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
