import { MembershipsGate } from '@/features/memberships/MembershipsGate';
import { PostsScreen } from '@/features/memberships/PostsScreen';

export default function SellerMembershipsPosts() {
  return (
    <MembershipsGate testID="posts-unavailable">
      <PostsScreen />
    </MembershipsGate>
  );
}
