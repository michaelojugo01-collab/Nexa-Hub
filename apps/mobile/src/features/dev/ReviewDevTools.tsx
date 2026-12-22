import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { refreshReviewReads } from '@/features/reviews/use-reviews';
import { mockReviews } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

/**
 * R11 tools (Dev settings, mock only): the two flags; rebuild the cached averages now (the
 * server's job runs within a minute); send "How was it?" requests now; run the nightly badge
 * job; and a burst of one-star reviews from new accounts (raises a bombing alert for admins).
 */
export function ReviewDevTools() {
  if (!mockReviews) return null;
  const server = mockReviews;

  async function done(message: string) {
    refreshReviewReads();
    await queryClient.invalidateQueries({ queryKey: queryKeys.myBadges });
    toast.show(message, 'success');
  }

  return (
    <Card flush className="px-4" testID="dev-reviews">
      <Text className="pt-3 text-sm font-display text-text">Reviews and badges (R11)</Text>
      <FlagToggle
        flag="reviews"
        title="Flag: reviews"
        subtitle="Write, read, reply, report; stars on cards and search (off by default)"
      />
      <FlagToggle
        flag="sellerBadges"
        title="Flag: sellerBadges"
        subtitle="Verified (admin-approved) and 100+ sold badges; Verified replaces Tier 1"
      />
      <View className="flex-row flex-wrap gap-2 py-3">
        <Button
          label="Refresh averages now"
          size="sm"
          variant="secondary"
          onPress={async () => {
            await server.flushAggregates();
            await done('Averages rebuilt');
          }}
          testID="dev-reviews-flush"
        />
        <Button
          label="Send review requests"
          size="sm"
          variant="secondary"
          onPress={async () => {
            await server.sendRequestsNow();
            await done('Review requests sent');
          }}
          testID="dev-reviews-requests"
        />
        <Button
          label="Run badge job"
          size="sm"
          variant="secondary"
          onPress={async () => {
            const r = await server.runJob();
            await done(
              `Badge job: ${r.newCandidates} for approval, ${r.removed} removed, ${r.sold100Awarded} 100+ sold`,
            );
          }}
          testID="dev-reviews-badge-job"
        />
        <Button
          label="Simulate review bombing"
          size="sm"
          variant="secondary"
          onPress={async () => {
            await server.simulateBombing();
            await done('Five one-star reviews on Adire; an alert waits in the admin panel');
          }}
          testID="dev-reviews-bombing"
        />
      </View>
    </Card>
  );
}
