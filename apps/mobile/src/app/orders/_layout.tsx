import { Stack } from 'expo-router';

import { useStackOptions } from '@/theme/stack-options';

export default function OrdersLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={{ ...options, headerShown: false }}>
      <Stack.Screen name="[id]/status" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
