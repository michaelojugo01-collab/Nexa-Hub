import { EmptyState, Screen } from '@/components';
import { TopBar } from '@/features/discover/TopBar';

/** Replaced in a later step (F10 category screen). */
export function CategoryScreen() {
  return (
    <Screen padded={false} testID="category-screen">
      <TopBar />
      <EmptyState title="Category" testID="category-placeholder" />
    </Screen>
  );
}
