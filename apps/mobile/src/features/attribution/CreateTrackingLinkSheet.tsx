import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Button, Chip, Input, Sheet, Text } from '@/components';
import { useMyProducts } from '@/features/products/use-my-products';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { useCreateTrackingLink } from './use-tracking-links';

const words = copy.create;

/**
 * New tracking link: a name and where it opens (the store or one live product). The server
 * checks the name (2–40, unique among active links), the product and the 50-link limit.
 */
export function CreateTrackingLinkSheet({
  visible,
  onClose,
  productSlug,
}: {
  visible: boolean;
  onClose: () => void;
  /** Opened from a product's share sheet: that product is chosen. */
  productSlug: string | null;
}) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState<'store' | 'product'>(productSlug ? 'product' : 'store');
  const [picked, setPicked] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | undefined>();
  const products = useMyProducts('live', visible);
  const live = useMemo(() => products.data?.pages.flatMap((p) => p.data) ?? [], [products.data]);
  const create = useCreateTrackingLink();

  // The product the share sheet was opened for (once the list has it), until another is picked.
  const productId =
    picked ?? (productSlug ? (live.find((p) => p.slug === productSlug)?.id ?? null) : null);

  function submit() {
    if (name.trim().length < 2) {
      setNameError(words.nameTooShort);
      return;
    }
    setNameError(undefined);
    create.mutate(
      { name: name.trim(), productId: target === 'product' ? productId : null },
      {
        onSuccess: (link) => {
          setName('');
          onClose();
          router.push({ pathname: '/seller/links/[id]', params: { id: link.id } });
        },
        onError: (error) => toast.show(errorMessage(error), 'error'),
      },
    );
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={words.title} testID="tracking-link-create">
      <View className="gap-4">
        <Input
          label={words.name}
          value={name}
          onChangeText={setName}
          helper={words.nameHelper}
          error={nameError}
          maxLength={40}
          autoCapitalize="sentences"
          testID="tracking-link-name"
        />
        <View className="gap-2">
          <Text className="font-display text-label uppercase text-text">{words.target}</Text>
          <View className="flex-row gap-2">
            <Chip
              label={words.store}
              selected={target === 'store'}
              onPress={() => setTarget('store')}
              testID="tracking-link-target-store"
            />
            <Chip
              label={words.product}
              selected={target === 'product'}
              onPress={() => setTarget('product')}
              testID="tracking-link-target-product"
            />
          </View>
        </View>
        {target === 'product' ? (
          live.length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2"
              accessibilityLabel={words.pickProduct}
              testID="tracking-link-products">
              {live.map((p) => (
                <Chip
                  key={p.id}
                  label={p.title}
                  selected={productId === p.id}
                  onPress={() => setPicked(p.id)}
                  testID={`tracking-link-product-${p.slug}`}
                />
              ))}
            </ScrollView>
          ) : (
            <Text className="text-body-sm text-text-muted">
              {products.isPending ? words.pickProduct : words.noProducts}
            </Text>
          )
        ) : null}
        <Button
          label={words.submit}
          onPress={submit}
          loading={create.isPending}
          disabled={target === 'product' && !productId}
          fullWidth
          testID="tracking-link-submit"
        />
      </View>
    </Sheet>
  );
}
