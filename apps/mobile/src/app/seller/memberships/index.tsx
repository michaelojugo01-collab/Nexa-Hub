import { MembershipsGate } from '@/features/memberships/MembershipsGate';
import { TiersScreen } from '@/features/memberships/TiersScreen';

export default function SellerMemberships() {
  return (
    <MembershipsGate testID="tiers-unavailable">
      <TiersScreen />
    </MembershipsGate>
  );
}
