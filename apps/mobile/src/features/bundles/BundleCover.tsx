import type { BundleCover as Cover } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { View } from 'react-native';

import { cn } from '@/lib/cn';

/**
 * A bundle's cover (R1): the uploaded image, or a 2 × 2 collage of up to four item covers
 * (the server picks them). Decorative: the title next to it says what it is.
 */
export function BundleCover({
  cover,
  className,
  testID,
}: {
  cover: Cover;
  className?: string;
  testID?: string;
}) {
  const urls = cover.imageUrls.slice(0, 4);
  const box = (bg: string) => cn('aspect-square w-full overflow-hidden rounded-lg', bg, className);
  if (cover.mode === 'upload' || urls.length <= 1) {
    return (
      <View className={box('bg-surface-muted')} accessible={false} testID={testID}>
        {urls[0] ? (
          <Image source={{ uri: urls[0] }} contentFit="cover" className="h-full w-full" />
        ) : null}
      </View>
    );
  }
  const cell = (i: number) => (
    <View key={i} className={'flex-1 bg-surface'}>
      {urls[i] ? (
        <Image source={{ uri: urls[i] }} contentFit="cover" className="h-full w-full" />
      ) : null}
    </View>
  );
  return (
    <View className={cn(box('bg-surface'), 'gap-0.5')} accessible={false} testID={testID}>
      <View className="flex-1 flex-row gap-0.5">{[0, 1].map(cell)}</View>
      {urls.length > 2 ? (
        <View className="flex-1 flex-row gap-0.5">
          {(urls.length > 3 ? [2, 3] : [2]).map(cell)}
        </View>
      ) : null}
    </View>
  );
}
