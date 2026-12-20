import { BroadcastsScreen } from '@/features/memberships/BroadcastsScreen';
import { MembershipsGate } from '@/features/memberships/MembershipsGate';

export default function SellerBroadcasts() {
  return (
    <MembershipsGate broadcast testID="broadcasts-unavailable">
      <BroadcastsScreen />
    </MembershipsGate>
  );
}
