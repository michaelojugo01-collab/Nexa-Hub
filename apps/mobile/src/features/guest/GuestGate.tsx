import { Button, EmptyState, Screen } from '@/components';
import { startAuth } from '@/features/auth/start-auth';
import { useReturnTo } from '@/features/stores/return-to';

import { guestCopy, type SignUpReason } from './copy';

const icons = {
  sell: 'storefront-outline',
  library: 'library-outline',
  messages: 'chatbubbles-outline',
  profile: 'person-circle-outline',
  buy: 'bag-outline',
  follow: 'heart-outline',
  restock: 'notifications-outline',
  report: 'flag-outline',
  campaign: 'megaphone-outline',
  ticket: 'ticket-outline',
  transfer: 'ticket-outline',
} as const;

/** A tab that needs an account, seen while looking around: what it is and one way in. */
export function GuestGate({
  reason,
  returnTo,
  testID,
}: {
  reason: SignUpReason;
  /** Where to land after signing up (the tab itself). */
  returnTo: string;
  testID: string;
}) {
  const text = guestCopy.reasons[reason];
  const go = (intent: 'signup' | 'signin') => {
    useReturnTo.getState().set(returnTo);
    startAuth(intent);
  };
  return (
    <Screen
      testID={testID}
      footer={
        <Button
          label={guestCopy.prompt.signIn}
          variant="secondary"
          onPress={() => go('signin')}
          testID={`${testID}-sign-in`}
        />
      }>
      <EmptyState
        icon={icons[reason]}
        title={text.title}
        description={text.body}
        actionLabel={guestCopy.prompt.create}
        onAction={() => go('signup')}
        className="flex-1"
        testID={`${testID}-empty`}
      />
    </Screen>
  );
}
