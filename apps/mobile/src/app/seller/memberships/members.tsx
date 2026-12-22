import { MembershipsGate } from '@/features/memberships/MembershipsGate';
import { MembersScreen } from '@/features/memberships/MembersScreen';

export default function SellerMembershipsMembers() {
  return (
    <MembershipsGate testID="members-unavailable">
      <MembersScreen />
    </MembershipsGate>
  );
}
