import { Button, FollowButton } from '@/components';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { useFollowStore } from '@/features/stores/use-follow-store';
import { useStore } from '@/features/stores/use-store';
import { useAuthStore } from '@/stores/auth-store';

/** The one action on a service that can’t be booked now: follow the seller to hear when it can. */
export function FollowSeller({ storeSlug, storeName }: { storeSlug: string; storeName: string }) {
  const signedIn = useAuthStore((s) => s.status === 'signedIn' && !s.onboarding);
  const store = useStore(storeSlug);
  const follow = useFollowStore(storeSlug);
  if (!signedIn) {
    return (
      <Button
        label="Follow"
        accessibilityLabel={`Follow ${storeName}`}
        onPress={() => promptSignUp('follow', `/store/${storeSlug}?follow=1`)}
        fullWidth
        testID="service-follow"
      />
    );
  }
  const s = store.data;
  return (
    <FollowButton
      following={!!s?.isFollowing}
      name={storeName}
      loading={store.isPending}
      onPress={() => {
        if (s) follow.mutate({ storeId: s.id, follow: !s.isFollowing });
        else void store.refetch();
      }}
      testID="service-follow"
    />
  );
}
