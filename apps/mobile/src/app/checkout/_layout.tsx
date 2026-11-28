import { Stack } from 'expo-router';

export default function CheckoutLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="mock-provider" options={{ presentation: 'fullScreenModal' }} />
      <Stack.Screen name="return" />
    </Stack>
  );
}
