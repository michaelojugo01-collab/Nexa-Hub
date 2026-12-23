import type { CartLine } from '@nexa/api-contract';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { View } from 'react-native';

import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  PriceText,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { ItemHeader } from '@/features/library/ItemHeader';
import { AvailabilityBadge } from '@/features/physical/PhysicalBuyerView';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';

import { cartCopy as words } from './copy';
import { useCart, useClearCart, useRemoveCartLine, useUpdateCartLine } from './use-cart';

/**
 * The cart (R5): one store's items, the server's prices, totals, stock limits and warnings.
 * Delivery and the total come at checkout. The app adds nothing up.
 */
export function CartScreen() {
  const online = useOnline();
  const cart = useCart();
  const clear = useClearCart();
  const data = cart.data;

  let body;
  if (cart.isPending) {
    body = (
      <View className="gap-4 px-5 pt-2" testID="cart-loading">
        <Skeleton className="h-6 w-1/2" />
        {[0, 1].map((i) => (
          <View key={i} className="flex-row gap-3">
            <Skeleton className="h-20 w-20 rounded-md" />
            <View className="flex-1 gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/3" />
            </View>
          </View>
        ))}
      </View>
    );
  } else if (cart.isError && !data) {
    const off = !online || isOfflineError(cart.error);
    body = (
      <ErrorState
        error={cart.error}
        variant={off ? 'offline' : undefined}
        message={off ? undefined : errorMessage(cart.error, words.error)}
        onRetry={() => void cart.refetch()}
        retrying={cart.isRefetching}
        testID="cart-error"
      />
    );
  } else if (!data || data.lines.length === 0) {
    body = (
      <EmptyState
        icon="bag-outline"
        title={words.emptyTitle}
        description={words.emptyBody}
        actionLabel={words.browse}
        onAction={() => router.navigate('/discover')}
        testID="cart-empty"
      />
    );
  } else {
    body = (
      <View className="gap-5 px-5 pb-6" testID="cart-filled">
        {data.store ? (
          <View className="flex-row items-center gap-3" testID="cart-store">
            <Avatar name={data.store.name} uri={data.store.avatarUrl} size="sm" />
            <Text className="flex-1 font-display text-subheading text-text">
              {words.from(data.store.name)}
            </Text>
          </View>
        ) : null}
        {data.problem ? (
          <InlineNotice tone="warning" message={data.problem} testID="cart-problem" />
        ) : null}
        <View className="gap-4">
          {data.lines.map((line) => (
            <CartRow key={line.id} line={line} />
          ))}
        </View>
        {data.subtotal ? (
          <View className="gap-1 border-t border-border pt-4" testID="cart-summary">
            <View className="flex-row items-center justify-between">
              <Text className="font-display text-label uppercase text-text-muted">
                {words.subtotal}
              </Text>
              <PriceText amountKobo={data.subtotal.amountKobo} testID="cart-subtotal" />
            </View>
            <Text className="text-caption text-text-muted">{words.deliveryLater}</Text>
          </View>
        ) : null}
        <Button
          label={words.clear}
          variant="ghost"
          size="sm"
          className="self-start"
          loading={clear.isPending}
          onPress={() =>
            clear.mutate(undefined, { onError: (e) => toast.show(errorMessage(e), 'error') })
          }
          testID="cart-clear"
        />
      </View>
    );
  }

  const ready = !!data && data.lines.length > 0;
  return (
    <Screen
      padded={false}
      scroll
      edges={['top', 'bottom']}
      testID="cart-screen"
      footer={
        ready ? (
          <Button
            label={words.checkout}
            fullWidth
            disabled={!data.canCheckout}
            onPress={() => router.push('/checkout/physical')}
            testID="cart-checkout"
          />
        ) : undefined
      }>
      <ItemHeader title={words.title} testID="cart-header" />
      {body}
    </Screen>
  );
}

/** One line: photo, title, option, the server's unit price and line total, quantity and remove. */
function CartRow({ line }: { line: CartLine }) {
  const update = useUpdateCartLine();
  const remove = useRemoveCartLine();
  const busy = update.isPending || remove.isPending;
  const id = `cart-line-${line.id}`;
  const fail = (e: unknown) => toast.show(errorMessage(e), 'error');
  const soldOut = line.maxQuantity === 0;
  return (
    <View className="gap-2" testID={id}>
      <View className="flex-row gap-3">
        {line.imageUrl ? (
          <Image
            source={{ uri: line.imageUrl }}
            contentFit="cover"
            className="h-20 w-20 rounded-md bg-surface-muted"
            accessible={false}
          />
        ) : (
          <View className="h-20 w-20 rounded-md bg-surface-muted" />
        )}
        <View className="flex-1 gap-1">
          <Text className="text-body text-text" numberOfLines={2}>
            {line.title}
          </Text>
          {line.variantLabel ? (
            <Text className="text-caption text-text-muted" testID={`${id}-variant`}>
              {line.variantLabel}
            </Text>
          ) : null}
          <View className="flex-row items-center gap-1">
            <PriceText amountKobo={line.unitPrice.amountKobo} size="sm" />
            <Text className="text-caption text-text-muted">{words.each}</Text>
          </View>
          {line.availability.state !== 'in_stock' ? (
            <View className="self-start">
              <AvailabilityBadge availability={line.availability} testID={`${id}-availability`} />
            </View>
          ) : null}
        </View>
        <PriceText amountKobo={line.lineTotal.amountKobo} testID={`${id}-total`} />
      </View>
      {line.warning ? (
        <InlineNotice tone="warning" message={line.warning} testID={`${id}-warning`} />
      ) : null}
      <View className="flex-row items-center justify-between">
        <View
          className="flex-row items-center gap-1"
          accessibilityLabel={words.quantity(line.quantity)}>
          <IconButton
            icon="remove"
            variant="filled"
            accessibilityLabel={words.less(line.title)}
            disabled={busy || soldOut || line.quantity <= 1}
            onPress={() =>
              update.mutate({ lineId: line.id, quantity: line.quantity - 1 }, { onError: fail })
            }
            testID={`${id}-less`}
          />
          <Text
            className="w-8 text-center font-display text-subheading text-text"
            testID={`${id}-quantity`}>
            {line.quantity}
          </Text>
          <IconButton
            icon="add"
            variant="filled"
            accessibilityLabel={words.more(line.title)}
            disabled={busy || soldOut || line.quantity >= line.maxQuantity}
            onPress={() =>
              update.mutate({ lineId: line.id, quantity: line.quantity + 1 }, { onError: fail })
            }
            testID={`${id}-more`}
          />
        </View>
        <Button
          label={words.remove}
          variant="ghost"
          size="sm"
          accessibilityLabel={words.removeLabel(line.title)}
          loading={remove.isPending}
          onPress={() => remove.mutate(line.id, { onError: fail })}
          testID={`${id}-remove`}
        />
      </View>
    </View>
  );
}
