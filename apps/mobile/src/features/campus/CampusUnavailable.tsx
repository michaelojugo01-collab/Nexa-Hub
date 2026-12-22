import { router } from 'expo-router';

import { EmptyState, Screen } from '@/components';
import { TopBar } from '@/features/discover/TopBar';

import { campusCopy } from './copy';

/** A link to an R7 screen while `studentMarketplace` is off. */
export function CampusUnavailable({
  bar = true,
}: {
  /** False under a native header. */ bar?: boolean;
}) {
  return (
    <Screen padded={false} testID="campus-unavailable">
      {bar ? <TopBar /> : null}
      <EmptyState
        icon="school-outline"
        title={campusCopy.marketplace.offTitle}
        actionLabel={campusCopy.marketplace.offAction}
        onAction={() => router.replace('/discover')}
        testID="campus-unavailable-state"
      />
    </Screen>
  );
}
