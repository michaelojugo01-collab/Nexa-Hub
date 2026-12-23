import { router, Stack, useCanGoBack } from 'expo-router';

import { Button, EmptyState, Screen } from '@/components';

import { flagsCopy as copy } from './copy';

/**
 * One page for a link that leads nowhere: a part of the app that isn't open yet (its release
 * flag is off) or an address that doesn't exist. It never names the part that is closed.
 */
export function NotAvailableScreen({ testID = 'not-available-state' }: { testID?: string }) {
  const back = useCanGoBack();
  return (
    <Screen
      edges={['top', 'bottom']}
      testID="not-available"
      footer={
        <Button
          label={copy.home}
          fullWidth
          onPress={() => router.replace('/')}
          testID="not-available-home"
        />
      }>
      <Stack.Screen options={{ title: '' }} />
      <EmptyState
        icon="compass-outline"
        title={copy.title}
        description={copy.body}
        actionLabel={back ? copy.back : undefined}
        onAction={back ? () => router.back() : undefined}
        className="flex-1"
        testID={testID}
      />
    </Screen>
  );
}
