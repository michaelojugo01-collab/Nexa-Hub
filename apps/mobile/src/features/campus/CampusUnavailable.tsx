import { router } from 'expo-router';

import { EmptyState, Screen } from '@/components';
import { TopBar } from '@/features/discover/TopBar';

import { campusCopy } from './copy';

/** A link to an R7 screen while `studentMarketplace` is off. */
export function CampusUnavailable() {
  return (
    <Screen padded={false} testID="campus-unavailable">
      <TopBar />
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
