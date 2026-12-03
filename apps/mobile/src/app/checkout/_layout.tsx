import { Stack } from 'expo-router';

import { useStackOptions } from '@/theme/stack-options';

export default function CheckoutLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={{ ...options, headerShown: false }}>
      <Stack.Screen name="mock-provider" options={{ presentation: 'fullScreenModal' }} />
      <Stack.Screen name="return" />
    </Stack>
  );
}
