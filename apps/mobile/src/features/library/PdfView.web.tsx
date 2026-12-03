import type { Ref } from 'react';
import { View } from 'react-native';

import type { PdfProps, PdfRef } from 'react-native-pdf';
import { Text } from '@/components';

/** Web preview build: no secure reader (purchases open in the iOS and Android apps). */
export function PdfView(_props: PdfProps & { ref?: Ref<PdfRef>; testID?: string }) {
  return (
    <View className="flex-1 items-center justify-center p-6" testID="pdf-web">
      <Text className="text-center text-sm text-text-muted">Open this in the Nexa Hub app.</Text>
    </View>
  );
}
