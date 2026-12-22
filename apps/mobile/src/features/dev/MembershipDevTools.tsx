import type { SavedCardOutcome } from '@nexa/mocks';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { refreshMemberships } from '@/features/memberships/use-memberships';
import { mockMemberships } from '@/lib/api/client';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

const OUTCOMES: { key: SavedCardOutcome; label: string }[] = [
  { key: 'success', label: 'Succeeds' },
  { key: 'declined', label: 'Declined' },
  { key: 'insufficient_funds', label: 'No funds' },
  { key: 'three_ds_failed', label: '3DS fails' },
  { key: 'pending', label: 'Slow' },
];

/**
 * R3 renewal tools (Dev settings, mock only): the two flags, and for each of the signed-in
 * user's memberships how the next card charge ends, "Renew now" (jump to the next due moment:
 * renewal, retry or lapse) and "End grace". "Advance time" in Earnings moves every clock.
 */
export function MembershipDevTools({ userId }: { userId: string }) {
  const subs = useQuery({
    queryKey: ['dev', 'memberships', userId],
    queryFn: () => mockMemberships!.devList(userId),
    enabled: !!mockMemberships,
  });
  if (!mockMemberships) return null;

  async function after(message: string) {
    await subs.refetch();
    await refreshMemberships();
    toast.show(message, 'success');
  }

  return (
    <Card flush className="px-4" testID="dev-memberships">
      <Text className="pt-3 text-sm font-display text-text">Memberships (R3)</Text>
      <FlagToggle
        flag="memberships"
        title="Flag: memberships"
        subtitle="Tiers, joining, Manage, Library Subscriptions (off by default)"
      />
      <FlagToggle
        flag="broadcast"
        title="Flag: broadcast"
        subtitle="Creator channels in Messages (needs memberships)"
      />
      <View className="gap-3 py-3">
        {subs.data?.length ? (
          subs.data.map((s) => (
            <View key={s.id} className="gap-2" testID={`dev-membership-${s.id}`}>
              <Text className="text-sm text-text">
                {s.storeSlug} · {s.tierName} · {s.status}
              </Text>
              <Text className="text-xs text-text-muted">Next card charge: {s.nextOutcome}</Text>
              <View className="flex-row flex-wrap gap-2">
                {OUTCOMES.map((o) => (
                  <Button
                    key={o.key}
                    label={o.label}
                    size="sm"
                    variant={s.nextOutcome === o.key ? 'primary' : 'secondary'}
                    onPress={async () => {
                      await mockMemberships!.devSetNextOutcome(s.id, o.key);
                      await after(`Next charge: ${o.label}`);
                    }}
                    testID={`dev-membership-${s.id}-outcome-${o.key}`}
                  />
                ))}
              </View>
              <View className="flex-row flex-wrap gap-2">
                <Button
                  label="Renew now"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    await mockMemberships!.devRenewNow(s.id);
                    await after('Ran the next renewal step');
                  }}
                  testID={`dev-membership-${s.id}-renew`}
                />
                <Button
                  label="End grace"
                  size="sm"
                  variant="secondary"
                  disabled={s.status !== 'past_due'}
                  onPress={async () => {
                    await mockMemberships!.devEndGrace(s.id);
                    await after('Grace ended');
                  }}
                  testID={`dev-membership-${s.id}-end-grace`}
                />
              </View>
            </View>
          ))
        ) : (
          <Text className="text-xs text-text-muted">
            No memberships for this account. Sign in as Chidi to try the fixtures.
          </Text>
        )}
      </View>
    </Card>
  );
}
