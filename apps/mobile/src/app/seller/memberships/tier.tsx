import { MembershipsGate } from '@/features/memberships/MembershipsGate';
import { TierEditorScreen } from '@/features/memberships/TierEditorScreen';

export default function SellerMembershipTier() {
  return (
    <MembershipsGate testID="tier-editor-unavailable">
      <TierEditorScreen />
    </MembershipsGate>
  );
}
