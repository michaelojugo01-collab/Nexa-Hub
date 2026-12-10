import { Stack } from 'expo-router';

import { useStackOptions } from '@/theme/stack-options';

export const unstable_settings = { initialRouteName: 'intent' };

export default function OnboardingLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={{ ...options, headerShown: false }}>
      <Stack.Screen name="intent" />
      <Stack.Screen name="username" />
      <Stack.Screen name="interests" />
    </Stack>
  );
}
