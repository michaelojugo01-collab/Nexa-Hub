import { Stack } from 'expo-router';

import { useStackOptions } from '@/theme/stack-options';

export default function ChannelsLayout() {
  const options = useStackOptions();
  return <Stack screenOptions={{ ...options, headerShown: false }} />;
}
