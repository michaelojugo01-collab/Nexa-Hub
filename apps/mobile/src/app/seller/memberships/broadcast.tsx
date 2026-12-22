import { BroadcastComposerScreen } from '@/features/memberships/BroadcastComposerScreen';
import { MembershipsGate } from '@/features/memberships/MembershipsGate';

export default function SellerBroadcastComposer() {
  return (
    <MembershipsGate broadcast testID="broadcast-composer-unavailable">
      <BroadcastComposerScreen />
    </MembershipsGate>
  );
}
