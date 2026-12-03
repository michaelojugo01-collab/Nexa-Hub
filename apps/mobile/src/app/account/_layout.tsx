import { Stack } from 'expo-router';

import { useStackOptions } from '@/theme/stack-options';

export default function AccountLayout() {
  const options = useStackOptions();
  return <Stack screenOptions={{ ...options, headerShown: true, headerBackTitle: 'Back' }} />;
}
