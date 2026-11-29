import { EmptyState, Screen } from '@/components';
import { TopBar } from '@/features/discover/TopBar';

/** Replaced in the next step (F10 search). */
export function SearchScreen() {
  return (
    <Screen padded={false} testID="search-screen">
      <TopBar title="Search" />
      <EmptyState title="Search" testID="search-placeholder" />
    </Screen>
  );
}
