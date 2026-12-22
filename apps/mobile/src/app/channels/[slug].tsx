import { ChannelScreen } from '@/features/memberships/ChannelScreen';
import { MembershipsGate } from '@/features/memberships/MembershipsGate';

export default function ChannelRoute() {
  return (
    <MembershipsGate broadcast testID="channel-unavailable">
      <ChannelScreen />
    </MembershipsGate>
  );
}
