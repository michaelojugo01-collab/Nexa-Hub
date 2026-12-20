import { MembershipsGate } from '@/features/memberships/MembershipsGate';
import { PostFileScreen } from '@/features/memberships/PostFileScreen';

export default function PostFileRoute() {
  return (
    <MembershipsGate testID="post-file-unavailable">
      <PostFileScreen />
    </MembershipsGate>
  );
}
