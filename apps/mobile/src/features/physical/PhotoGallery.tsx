import type { ImageVariants } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppModal, Button, IconButton, Text } from '@/components';
import { ThemeScope } from '@/theme/ThemeProvider';

import { copy } from './copy';

const MAX_ZOOM = 4;

/**
 * The item's photos (the server's order, the first is the cover): swipe between them, tap one
 * to open it full screen and pinch to zoom (gesture-handler and Reanimated, already in the app).
 */
export function PhotoGallery({
  photos,
  title,
  testID = 'photo-gallery',
}: {
  photos: ImageVariants[];
  title: string;
  testID?: string;
}) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState<number | null>(null);

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = Math.round(e.nativeEvent.contentOffset.x / Math.max(width, 1));
    if (next !== index) setIndex(next);
  }

  if (photos.length === 0) {
    return <View className="aspect-4/3 w-full bg-surface-muted" testID={`${testID}-empty`} />;
  }
  return (
    <View testID={testID}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        testID={`${testID}-pager`}>
        {photos.map((photo, i) => (
          <Pressable
            key={photo.large}
            onPress={() => setZoomed(i)}
            accessibilityRole="imagebutton"
            accessibilityLabel={copy.buyer.photoOf(title, i + 1, photos.length)}
            style={{ width }}
            className="aspect-4/3 bg-surface-muted"
            testID={`${testID}-photo-${i}`}>
            <Image
              source={{ uri: photo.medium }}
              contentFit="cover"
              className="h-full w-full"
              accessible={false}
            />
          </Pressable>
        ))}
      </ScrollView>
      {photos.length > 1 ? (
        <View
          className="flex-row justify-center gap-1.5 pt-2"
          accessible
          accessibilityLabel={copy.buyer.photoOf(title, index + 1, photos.length)}
          testID={`${testID}-dots`}>
          {photos.map((photo, i) => (
            <View
              key={photo.large}
              className={
                i === index
                  ? 'h-1.5 w-4 rounded-full bg-text'
                  : 'h-1.5 w-1.5 rounded-full bg-border-strong'
              }
            />
          ))}
        </View>
      ) : null}
      {zoomed !== null && photos[zoomed] ? (
        <PhotoZoom
          photo={photos[zoomed]!}
          label={copy.buyer.photoOf(title, zoomed + 1, photos.length)}
          onClose={() => setZoomed(null)}
          testID={`${testID}-zoom`}
        />
      ) : null}
    </View>
  );
}

function PhotoZoom({
  photo,
  label,
  onClose,
  testID,
}: {
  photo: ImageVariants;
  label: string;
  onClose: () => void;
  testID: string;
}) {
  const { width } = useWindowDimensions();
  const zoom = useSharedValue(1);
  const startZoom = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const pinch = usePinchGesture({
    runOnJS: false,
    onBegin: () => {
      'worklet';
      startZoom.value = zoom.value;
    },
    onUpdate: (e) => {
      'worklet';
      zoom.value = Math.min(MAX_ZOOM, Math.max(1, startZoom.value * e.scale));
    },
  });
  const pan = usePanGesture({
    runOnJS: false,
    onBegin: () => {
      'worklet';
      startX.value = tx.value;
      startY.value = ty.value;
    },
    onUpdate: (e) => {
      'worklet';
      // Only as far as the zoomed photo reaches past the screen.
      const max = (width * (zoom.value - 1)) / 2;
      tx.value = Math.min(max, Math.max(-max, startX.value + e.translationX));
      ty.value = Math.min(max, Math.max(-max, startY.value + e.translationY));
    },
  });
  const gesture = useSimultaneousGestures(pinch, pan);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: zoom.value }],
  }));

  function reset() {
    zoom.set(1);
    tx.set(0);
    ty.set(0);
  }

  return (
    <AppModal visible animationType="fade" onRequestClose={onClose}>
      <ThemeScope>
        <GestureHandlerRootView className="flex-1">
          <SafeAreaView className="flex-1 bg-bg" testID={testID}>
            <View className="flex-row items-center justify-between px-5 py-2">
              <IconButton
                icon="close"
                accessibilityLabel={copy.buyer.closeZoom}
                onPress={onClose}
                className="-ml-3"
                testID={`${testID}-close`}
              />
              <Button
                label={copy.buyer.resetZoom}
                variant="ghost"
                size="sm"
                onPress={reset}
                testID={`${testID}-reset`}
              />
            </View>
            <View className="flex-1 items-center justify-center overflow-hidden">
              <GestureDetector gesture={gesture}>
                <Animated.View
                  style={[{ width, height: width }, style]}
                  accessible
                  accessibilityLabel={label}>
                  <Image
                    source={{ uri: photo.large }}
                    contentFit="contain"
                    className="h-full w-full"
                    accessible={false}
                  />
                </Animated.View>
              </GestureDetector>
            </View>
            <Text className="pb-4 text-center text-caption text-text-muted">
              {copy.buyer.zoomHint}
            </Text>
          </SafeAreaView>
        </GestureHandlerRootView>
      </ThemeScope>
    </AppModal>
  );
}
