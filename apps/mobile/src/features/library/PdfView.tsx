import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { ComponentType, Ref } from 'react';
import { View } from 'react-native';

import type { PdfProps, PdfRef } from 'react-native-pdf';
import { Text } from '@/components';

/**
 * react-native-pdf, loaded lazily: it is native code that Expo Go doesn't have, so in Expo Go
 * this shows a notice instead of crashing (docs/dev-build.md).
 */
const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

type PdfComponent = ComponentType<PdfProps & { ref?: Ref<PdfRef> }>;

// A plain import would load the native view in Expo Go too, so it is required conditionally.
const Pdf: PdfComponent | null = inExpoGo
  ? null
  : // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('react-native-pdf') as { default: PdfComponent }).default;

export function PdfView({ ref, ...props }: PdfProps & { ref?: Ref<PdfRef>; testID?: string }) {
  if (!Pdf) {
    return (
      <View className="flex-1 items-center justify-center p-6" testID="pdf-needs-dev-build">
        <Text className="text-center text-sm text-text-muted">
          The reader needs the development build. Expo Go doesn’t include the PDF viewer.
        </Text>
      </View>
    );
  }
  return <Pdf ref={ref} {...props} />;
}
