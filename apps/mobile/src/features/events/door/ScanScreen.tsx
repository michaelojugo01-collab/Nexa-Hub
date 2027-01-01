import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, Screen, ScreenHeader, Text } from '@/components';
import { PretendScanner } from '@/features/dev/PretendScanner';
import { PermissionPrimer } from '@/features/guidance/PermissionPrimer';
import { config } from '@/lib/config';

import { useDoorStatus } from '../use-door-events';
import { useAwake } from '../use-bright-screen';
import { doorCopy } from './copy';
import { SyncBar, useChecker, useDoorSession } from './door-ui';
import { ResultView } from './ResultView';

const words = doorCopy.scan;

/** /tickets/door/[id]/scan (R15): the camera, and the answer over the whole screen. */
export function ScanScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { online } = useDoorSession(id);
  const status = useDoorStatus(id).data;
  const focused = useIsFocused();
  const [permission, ask] = useCameraPermissions();
  const [asking, setAsking] = useState(false);
  const c = useChecker(id);
  useAwake('door');
  const find = () => router.replace({ pathname: '/tickets/door/[id]/find', params: { id } });
  const standing = permission?.canAskAgain === false ? 'blocked' : 'ask';
  return (
    <View className="flex-1">
      <Screen padded={false} edges={['top', 'bottom']} testID="scan-screen">
        <ScreenHeader
          title={status?.checkedInLabel ?? words.title}
          fallback="/tickets/door"
          testID="scan-header"
        />
        <View className="flex-1 gap-4 px-5 py-3">
          {permission?.granted ? (
            <View className="flex-1 overflow-hidden rounded-lg bg-surface-muted">
              {focused ? (
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={c.result || c.checking ? undefined : (b) => c.scan(b.data)}
                  testID="scan-camera"
                />
              ) : null}
              <View className="flex-1 items-center justify-center" pointerEvents="none">
                <View className="aspect-square w-3/5 rounded-lg border-2 border-accent" />
              </View>
            </View>
          ) : (
            <View className="flex-1 justify-center">
              {permission ? (
                <EmptyState
                  icon="camera-outline"
                  title={doorCopy.camera.title}
                  description={doorCopy.camera.body}
                  actionLabel={doorCopy.camera.start}
                  onAction={() => setAsking(true)}
                  testID="scan-permission"
                />
              ) : null}
            </View>
          )}
          <Text
            className={`text-center text-body-sm ${c.problem ? 'text-error' : 'text-text-muted'}`}
            accessibilityLiveRegion="polite"
            testID="scan-hint">
            {c.problem ?? (c.checking ? words.checking : words.hint)}
          </Text>
          <SyncBar id={id} online={online} />
          {config.useMocks ? (
            <PretendScanner eventId={id} label={words.pretend} onScan={c.scan} />
          ) : null}
          <Button
            label={doorCopy.hub.find}
            variant="secondary"
            fullWidth
            onPress={find}
            testID="scan-find"
          />
        </View>
      </Screen>
      <PermissionPrimer
        standing={asking ? standing : null}
        words={doorCopy.camera}
        onContinue={() => void ask()}
        onInstead={find}
        onClose={() => setAsking(false)}
        testID="scan-primer"
      />
      {c.result ? <ResultView result={c.result} onNext={c.next} /> : null}
    </View>
  );
}
