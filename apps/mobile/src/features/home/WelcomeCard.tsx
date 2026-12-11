import type { WelcomeItemId } from '@nexa/api-contract';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Card, IconButton, ListItem, SelectionMark, Text } from '@/components';
import { onboardingCopy } from '@/features/onboarding/copy';
import { useOnboarding, useUpdateOnboarding } from '@/features/onboarding/use-onboarding';
import { toast } from '@/stores/toast-store';

const copy = onboardingCopy.welcomeCard;

const OPEN: Record<WelcomeItemId, () => void> = {
  search: () => router.push('/search'),
  follow_store: () => router.push('/discover'),
  open_product: () =>
    router.push({ pathname: '/discover/[list]', params: { list: 'trending' } }),
};

/**
 * Onboarding: an inline card on Home (not a pop-up) with three things to try. The server
 * decides whether it shows and which items are done (`welcome` in GET /v1/me/onboarding);
 * the app only draws it and sends the dismissal.
 */
export function WelcomeCard() {
  const onboarding = useOnboarding();
  const update = useUpdateOnboarding();
  const [hidden, setHidden] = useState(false);
  const { refetch } = onboarding;

  // Back on Home after trying something: ask the server what is done now.
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const welcome = onboarding.data?.welcome;
  if (!welcome?.show || hidden) return null;

  const dismiss = () => {
    setHidden(true);
    update.mutate(
      { dismiss: ['card:welcome'] },
      {
        onError: (error) => {
          setHidden(false);
          toast.show(error.message, 'error');
        },
      },
    );
  };

  return (
    <View className="px-5" testID="home-welcome">
      <Card flush className="px-5 pt-4">
        <View className="flex-row items-start gap-2">
          <View className="flex-1 gap-1">
            <Text accessibilityRole="header" className="font-display text-heading text-text">
              {copy.title}
            </Text>
            <Text className="text-body-sm text-text-muted">{copy.subtitle}</Text>
          </View>
          <IconButton
            icon="close"
            onPress={dismiss}
            accessibilityLabel={copy.dismiss}
            testID="home-welcome-dismiss"
            className="-mr-3 -mt-2"
          />
        </View>
        <View className="pt-1">
          {welcome.items.map((item, i) => {
            const words = copy.items[item.id];
            return (
              <ListItem
                key={item.id}
                icon={words.icon}
                title={words.title}
                subtitle={words.body}
                right={<SelectionMark kind="checkbox" selected={item.done} />}
                accessibilityHint={item.done ? copy.done : undefined}
                onPress={OPEN[item.id]}
                last={i === welcome.items.length - 1}
                testID={`home-welcome-${item.id}`}
              />
            );
          })}
        </View>
      </Card>
    </View>
  );
}
