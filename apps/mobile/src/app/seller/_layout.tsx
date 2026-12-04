import { Stack } from 'expo-router';

import { useStackOptions } from '@/theme/stack-options';

export default function SellerLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={{ ...options, headerShown: true, headerBackTitle: 'Back' }}>
      <Stack.Screen name="setup" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="published" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="edit" options={{ title: 'Edit store' }} />
      <Stack.Screen name="earnings/index" options={{ headerShown: false }} />
      <Stack.Screen name="earnings/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="bank-account" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="payout-history/index" options={{ headerShown: false }} />
      <Stack.Screen name="payout-history/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="payout-help" options={{ headerShown: false }} />
      <Stack.Screen name="verification/index" options={{ headerShown: false }} />
      <Stack.Screen name="verification/tier1" options={{ headerShown: false }} />
      <Stack.Screen name="verification/documents" options={{ headerShown: false }} />
      <Stack.Screen name="statement" options={{ headerShown: false }} />
      <Stack.Screen name="requests" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/index" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/[section]" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/metric/[key]" options={{ headerShown: false }} />
      <Stack.Screen name="analytics/product/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="products/new" options={{ title: 'Add product' }} />
      <Stack.Screen name="products/[id]/index" options={{ headerShown: false }} />
      <Stack.Screen
        name="products/[id]/published"
        options={{ headerShown: false, gestureEnabled: false }}
      />
    </Stack>
  );
}
