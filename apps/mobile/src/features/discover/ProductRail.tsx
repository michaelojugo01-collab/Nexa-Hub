import { spacing } from '@nexa/ui';
import type { ProductSummary } from '@nexa/api-contract';
import { FlashList } from '@shopify/flash-list';
import { View } from 'react-native';

import { ProductCard } from '@/components';

import { smallImage } from './navigation';

type Props = {
  products: ProductSummary[];
  onPress: (product: ProductSummary, position: number) => void;
  testID: string;
};

/** A horizontal row of products (Home and Discover sections; at most 10 from the server). */
export function ProductRail({ products, onPress, testID }: Props) {
  return (
    <FlashList
      horizontal
      data={products}
      keyExtractor={(p) => p.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: spacing[4] }}
      testID={testID}
      renderItem={({ item, index }) => (
        <View className="w-40 px-1">
          <ProductCard
            title={item.title}
            storeName={item.store.name}
            priceKobo={item.price.amountKobo}
            compareAtKobo={item.compareAtPrice?.amountKobo}
            priceLabel={item.pricing?.mode === 'pwyw' ? item.pricing.label : null}
            imageUrl={smallImage(item)}
            priceFrom={item.priceFrom}
            availability={item.availability}
            rating={item.rating}
            typeLabel={item.typeName}
            studentLabel={item.store.studentBadge?.label}
            featured={item.featured}
            onPress={() => onPress(item, index)}
            testID={`${testID}-item-${item.id}`}
          />
        </View>
      )}
    />
  );
}
