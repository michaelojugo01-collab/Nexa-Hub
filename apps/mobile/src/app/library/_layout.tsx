import { Stack } from 'expo-router';

import { useStackOptions } from '@/theme/stack-options';

export default function LibraryLayout() {
  const options = useStackOptions();
  return <Stack screenOptions={{ ...options, headerShown: false }} />;
}
