import { MembershipsGate } from '@/features/memberships/MembershipsGate';
import { PostScreen } from '@/features/memberships/PostScreen';

export default function PostRoute() {
  return (
    <MembershipsGate testID="post-gate-unavailable">
      <PostScreen />
    </MembershipsGate>
  );
}
