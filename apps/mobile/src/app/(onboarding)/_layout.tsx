import { Stack } from 'expo-router';

import { useStackOptions } from '@/theme/stack-options';

export const unstable_settings = { initialRouteName: 'intent' };

export default function OnboardingLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={{ ...options, headerShown: false }}>
      <Stack.Screen name="intent" />
      {/* R7: only after "I'm a student" (behind `studentMarketplace`). */}
      <Stack.Screen name="student-campus" />
      <Stack.Screen name="username" />
      <Stack.Screen name="interests" />
    </Stack>
  );
}
