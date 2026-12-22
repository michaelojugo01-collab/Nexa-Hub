import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { View } from 'react-native';
import Reanimated from 'react-native-reanimated';

import { Button, Card, IconButton, Text } from '@/components';
import { useOnboarding, useUpdateOnboarding } from '@/features/onboarding/use-onboarding';
import { errorMessage } from '@/lib/api/error-message';
import { useFlagByName } from '@/lib/flags';
import { useMotion } from '@/lib/motion/use-motion';
import { toast } from '@/stores/toast-store';

import { guidanceCopy } from './copy';
import { useAnnouncements } from './use-announcements';

/**
 * "What's new" on a screen: the first announcement for it whose release flag is on and that
 * this person hasn't closed. One card at most per screen, never a carousel. Closing it is
 * saved on the server (`announcement:<id>`), so it never comes back.
 */
export function AnnouncementCard({ screen, className }: { screen: string; className?: string }) {
  const m = useMotion();
  const list = useAnnouncements();
  const onboarding = useOnboarding();
  const update = useUpdateOnboarding();
  const flagOn = useFlagByName();
  const dismissed = onboarding.data?.dismissed;
  const item = dismissed
    ? list.data?.data.find(
        (a) => a.screen === screen && flagOn(a.flag) && !dismissed.includes(`announcement:${a.id}`),
      )
    : undefined;
  if (!item) return null;
  const testID = `announcement-${item.id}`;
  const close = () =>
    update.mutate(
      { dismiss: [`announcement:${item.id}`] },
      { onError: (error) => toast.show(errorMessage(error), 'error') },
    );
  return (
    <Reanimated.View entering={m.entering('fade')} className={className}>
      <Card className="gap-2" testID={testID}>
        <View className="flex-row items-start gap-2">
          <View className="flex-1 gap-1">
            <Text variant="overline" className="text-text-muted">
              {guidanceCopy.newDot}
            </Text>
            <Text variant="subheading" className="text-text" accessibilityRole="header">
              {item.title}
            </Text>
          </View>
          <IconButton
            icon="close"
            accessibilityLabel={guidanceCopy.announcementClose(item.title)}
            onPress={close}
            testID={`${testID}-close`}
          />
        </View>
        <Text className="text-body text-text">{item.body}</Text>
        {item.action ? (
          <Button
            label={item.action.label}
            variant="secondary"
            size="sm"
            onPress={() => {
              close();
              router.push(item.action!.href as Href);
            }}
            testID={`${testID}-action`}
          />
        ) : null}
      </Card>
    </Reanimated.View>
  );
}
