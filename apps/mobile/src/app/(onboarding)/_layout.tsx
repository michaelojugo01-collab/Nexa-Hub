import { Stack } from 'expo-router';

import { useStackOptions } from '@/theme/stack-options';

export const unstable_settings = { initialRouteName: 'add-email' };

export default function OnboardingLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={{ ...options, headerShown: false }}>
      <Stack.Screen name="add-email" />
      <Stack.Screen name="username" />
      <Stack.Screen name="photo" />
      <Stack.Screen name="interests" />
    </Stack>
  );
}
