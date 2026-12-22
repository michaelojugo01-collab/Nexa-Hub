import { MembershipsGate } from '@/features/memberships/MembershipsGate';
import { ManageMembershipScreen } from '@/features/memberships/ManageMembershipScreen';

export default function ManageMembership() {
  return (
    <MembershipsGate testID="manage-unavailable">
      <ManageMembershipScreen />
    </MembershipsGate>
  );
}
