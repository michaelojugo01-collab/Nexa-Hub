import { router, useCanGoBack } from 'expo-router';
import { View } from 'react-native';

import { IconButton, Text } from '@/components';

type AuthHeaderProps = {
  title: string;
  subtitle?: string;
  /** Show a back button (default true) */
  back?: boolean;
};

/** Title block shared by the sign-in and onboarding screens. */
export function AuthHeader({ title, subtitle, back = true }: AuthHeaderProps) {
  // The hook re-renders when the history changes; router.canGoBack() during render can be stale.
  const canGoBack = useCanGoBack();
  return (
    <View className="gap-2 pb-6 pt-2">
      {back && canGoBack ? (
        <IconButton
          icon="chevron-back"
          onPress={() => router.back()}
          accessibilityLabel="Go back"
          testID="auth-back"
          className="-ml-3 mb-2"
        />
      ) : null}
      <Text accessibilityRole="header" className="font-display text-title text-text">
        {title}
      </Text>
      {subtitle ? <Text className="text-body text-text-muted">{subtitle}</Text> : null}
    </View>
  );
}
