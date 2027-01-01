import type { EventGuestUpdate, EventReview } from '@nexa/api-contract';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Card, EmptyState, Screen, ScreenHeader, Text } from '@/components';
import { PagedList } from '@/features/common/query-ui';
import { StarRow } from '@/features/reviews/Stars';

import { copy } from './copy';
import { dateTimeLabel } from './DateTimeField';
import { useEventReviews, useEventUpdates } from './use-events';

/** One message from the organiser, or a change the server wrote down (also in the composer). */
export function UpdateCard({ update: u }: { update: EventGuestUpdate }) {
  return (
    <Card className="mx-5 mb-3 gap-1.5" testID={`update-${u.id}`}>
      <Text variant="label" className="text-text">
        {u.title}
      </Text>
      <Text className="text-body text-text">{u.message}</Text>
      <Text className="text-caption text-text-muted">{dateTimeLabel(u.at)}</Text>
    </Card>
  );
}

/** /events/[id]/updates (R15): the organiser's messages for guests. Nobody can answer here. */
export function EventUpdatesScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const query = useEventUpdates(id);
  const words = copy.updates;
  return (
    <Screen padded={false} testID="event-updates-screen">
      <ScreenHeader title={words.title} fallback="/tickets" testID="event-updates-header" />
      <PagedList
        query={query}
        testID="event-updates"
        header={<Text className="px-5 py-4 text-body-sm text-text-muted">{words.body}</Text>}
        empty={
          <EmptyState
            icon="megaphone-outline"
            title={words.emptyTitle}
            description={words.emptyBody}
            testID="event-updates-empty"
          />
        }
        renderItem={(u) => <UpdateCard update={u} />}
      />
    </Screen>
  );
}

function ReviewRow({ review: r }: { review: EventReview }) {
  return (
    <Card className="mx-5 mb-3 gap-1.5" testID={`event-review-${r.id}`}>
      <StarRow rating={r.rating} />
      {r.comment ? <Text className="text-body text-text">{r.comment}</Text> : null}
      <Text className="text-caption text-text-muted">{`${r.authorName} · ${r.eventTitle}`}</Text>
    </Card>
  );
}

/** /events/[id]/reviews (R15): what guests said about this organiser's events. */
export function EventReviewsScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const query = useEventReviews(id);
  const rating = query.data?.pages[0]?.ratingLabel;
  const words = copy.review;
  return (
    <Screen padded={false} testID="event-reviews-screen">
      <ScreenHeader title={words.listTitle} fallback="/events" testID="event-reviews-header" />
      <PagedList
        query={query}
        testID="event-reviews"
        header={
          <View className="px-5 py-4">
            {rating ? (
              <Text variant="heading" className="text-text" testID="event-reviews-rating">
                {rating}
              </Text>
            ) : null}
          </View>
        }
        empty={
          <EmptyState
            icon="star-outline"
            title={words.emptyTitle}
            description={words.emptyBody}
            testID="event-reviews-empty"
          />
        }
        renderItem={(r) => <ReviewRow review={r} />}
      />
    </Screen>
  );
}
