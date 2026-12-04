import { Stack } from 'expo-router';

import { useStackOptions } from '@/theme/stack-options';

export const unstable_settings = { initialRouteName: 'welcome' };

export default function AuthLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={{ ...options, headerShown: false }}>
      <Stack.Screen name="welcome" />
      <Stack.Screen name="phone" />
      <Stack.Screen name="email-sign-in" />
      <Stack.Screen name="verify" />
      <Stack.Screen name="accept-terms" />
    </Stack>
  );
}
