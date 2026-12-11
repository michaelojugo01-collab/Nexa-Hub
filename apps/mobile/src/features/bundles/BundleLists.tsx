import { View } from 'react-native';

import { Text } from '@/components';
import { useFeatureFlag } from '@/lib/flags';

import { BundleRow } from './BundleRow';
import { copy } from './copy';
import { useBundlesWithProduct, useStoreBundles } from './use-bundles';

/** Store page (R1): the store's live bundles. Nothing while the flag is off or there are none. */
export function StoreBundles({ storeSlug }: { storeSlug: string }) {
  const on = useFeatureFlag('bundles');
  const list = useStoreBundles(storeSlug);
  const rows = list.data?.data ?? [];
  if (!on || rows.length === 0) return null;
  return (
    <View className="gap-2 px-5 pt-4" testID="store-bundles">
      <Text variant="label" accessibilityRole="header" className="text-text">
        {copy.storeRail}
      </Text>
      {rows.map((b) => (
        <BundleRow key={b.id} bundle={b} testID={`store-bundle-${b.id}`} />
      ))}
    </View>
  );
}

/** Product page (R1): live bundles that contain this product. */
export function AlsoInBundles({ productId }: { productId: string }) {
  const on = useFeatureFlag('bundles');
  const list = useBundlesWithProduct(productId);
  const rows = list.data?.data ?? [];
  if (!on || rows.length === 0) return null;
  return (
    <View className="gap-2" testID="also-in-bundles">
      <Text variant="label" accessibilityRole="header" className="text-text">
        {copy.alsoIn}
      </Text>
      {rows.map((b) => (
        <BundleRow key={b.id} bundle={b} testID={`also-in-bundle-${b.id}`} />
      ))}
    </View>
  );
}
