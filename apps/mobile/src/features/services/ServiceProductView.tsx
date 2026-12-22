import type { Money, Product, ServicePackage } from '@nexa/api-contract';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Sheet, Text } from '@/components';
import { FollowSeller } from '@/features/campus/FollowSeller';
import { copy as chatCopy } from '@/features/chat/copy';
import { StartChatButton } from '@/features/chat/StartChatButton';
import { CheckoutPanel } from '@/features/checkout/BuySheet';
import { promptSignUp } from '@/features/guest/sign-up-prompt';
import { JoinSheet } from '@/features/memberships/JoinSheet';
import { track } from '@/lib/analytics';
import { queryKeys } from '@/lib/api/query-keys';

import { copy } from './copy';
import { ServiceBuyerView } from './ServiceBuyerView';

/** The service page (R9): choose a package, then the F6 checkout in a sheet. */
export function ServiceProductView({ product, signedIn }: { product: Product; signedIn: boolean }) {
  const [ordering, setOrdering] = useState<ServicePackage | null>(null);
  const own = !!product.viewer?.isOwnProduct;

  function order(pkg: ServicePackage) {
    track('buy_tapped', { productId: product.id });
    if (!signedIn) {
      promptSignUp('buy', `/product/${product.storeInfo.slug}/${product.slug}`);
      return;
    }
    setOrdering(pkg);
  }

  return (
    <>
      <ServiceBuyerView
        title={product.title}
        typeName={product.typeName}
        description={product.description}
        images={product.images}
        service={product.service!}
        store={product.storeInfo}
        onOrder={order}
        secondary={
          signedIn && !own ? (
            <StartChatButton
              to={{ storeSlug: product.storeInfo.slug }}
              context={{ productId: product.id }}
              label={chatCopy.start.askSeller}
              variant="secondary"
              size="sm"
              testID="service-ask-seller"
            />
          ) : undefined
        }
        action={
          own ? (
            <Text
              className="rounded-full bg-surface-muted px-5 py-3 text-center text-body-sm text-text-muted"
              testID="service-own">
              {copy.buyer.own}
            </Text>
          ) : product.service!.booking.open ? undefined : (
            // R7-5: nothing to pay yet, so Follow takes the Book button's place.
            <FollowSeller storeSlug={product.storeInfo.slug} storeName={product.storeInfo.name} />
          )
        }
      />
      {ordering?.retainer ? (
        // R9-D12: a monthly package is joined like a membership (R3), and paid like any order.
        <JoinSheet
          visible
          tier={ordering}
          storeName={product.storeInfo.name}
          service={product.title}
          onClose={() => setOrdering(null)}
          testID="retainer-join"
        />
      ) : null}
      <ServiceBuySheet
        key={ordering?.id ?? 'none'}
        product={product}
        pkg={ordering?.retainer ? null : ordering}
        onClose={() => setOrdering(null)}
      />
    </>
  );
}

/**
 * Order one package: what was chosen, the server's price, the Buyer Protection line and Pay.
 * If the price moved, the buyer sees the new one before anything is charged.
 */
function ServiceBuySheet({
  product,
  pkg,
  onClose,
  testID = 'service-buy',
}: {
  product: Product;
  pkg: ServicePackage | null;
  onClose: () => void;
  testID?: string;
}) {
  const client = useQueryClient();
  const [expected, setExpected] = useState<Money | null>(pkg?.price ?? null);
  return (
    <Sheet visible={!!pkg} onClose={onClose} title={copy.buy.title} testID={testID}>
      {pkg && expected ? (
        <View className="gap-4 pb-2">
          <View className="gap-1" testID={`${testID}-summary`}>
            <Text className="font-display text-subheading text-text">{product.title}</Text>
            <Text className="text-body-sm text-text-muted">
              {`${pkg.name} · ${pkg.deliveryLabel} · ${pkg.revisionsLabel}`}
            </Text>
          </View>
          <CheckoutPanel
            request={{
              service: { productId: product.id, packageId: pkg.id, expectedPrice: expected },
              slot: `service:${product.id}:${pkg.id}:${expected.amountKobo}`,
            }}
            onClose={onClose}
            onAcceptPrice={(amountKobo) => {
              setExpected({ amountKobo, currency: 'NGN' });
              void client.invalidateQueries({
                queryKey: queryKeys.publicProduct(product.storeInfo.slug, product.slug),
              });
            }}
            trackId={product.id}
            testID={testID}
          />
        </View>
      ) : null}
    </Sheet>
  );
}
