import { MembershipsGate } from '@/features/memberships/MembershipsGate';
import { PostEditorScreen } from '@/features/memberships/PostEditorScreen';

export default function SellerMembershipsPostEditor() {
  return (
    <MembershipsGate testID="post-editor-unavailable">
      <PostEditorScreen />
    </MembershipsGate>
  );
}
