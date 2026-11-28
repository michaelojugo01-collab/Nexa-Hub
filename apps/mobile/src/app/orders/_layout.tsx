import { Stack } from 'expo-router';

export default function OrdersLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="[id]/status" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
