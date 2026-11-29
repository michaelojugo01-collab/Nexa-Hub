import { Screen } from '@/components';
import { DiscoverScreen } from '@/features/discover/DiscoverScreen';

export default function DiscoverTab() {
  return (
    <Screen padded={false} testID="discover-tab">
      <DiscoverScreen />
    </Screen>
  );
}
