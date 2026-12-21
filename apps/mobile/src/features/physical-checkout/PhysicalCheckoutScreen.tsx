import { router } from 'expo-router';
import { View } from 'react-native';

import {
  Button,
  EmptyState,
  ErrorState,
  PriceText,
  Screen,
  Skeleton,
  StepProgress,
  Text,
} from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { useCart } from '@/features/cart/use-cart';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';

import { ChoiceRow } from './ChoiceRow';
import { checkoutCopy as words } from './copy';
import { useCheckoutDraft } from './draft-store';
import { useAddresses, useCreatePhysicalOrder, useDeliveryQuotes } from './use-physical-checkout';

/**
 * Checkout, step 1 of 2 (R5): where it goes and how. Addresses are the buyer's; delivery
 * options and their prices are the server's quotes (unavailable ones say why). Continue asks
 * the server to create the order and hold the items; the total comes back from it.
 */
export function PhysicalCheckoutScreen() {
  const online = useOnline();
  const cart = useCart();
  const addresses = useAddresses();
  const draft = useCheckoutDraft();
  const create = useCreatePhysicalOrder();

  const saved = addresses.data ?? [];
  const addressId =
    draft.addressId && saved.some((a) => a.id === draft.addressId)
      ? draft.addressId
      : (saved.find((a) => a.isDefault)?.id ?? null);
  const quotes = useDeliveryQuotes(addressId, !!cart.data?.canCheckout && addresses.isSuccess);
  const options = quotes.data?.data ?? [];
  const chosen =
    options.find((q) => q.id === draft.quoteId && q.available) ??
    options.find((q) => q.available) ??
    null;

  function onContinue() {
    if (!chosen || !quotes.data) {
      toast.show(words.chooseOption, 'info');
      return;
    }
    create.mutate(
      {
        cartVersion: quotes.data.cartVersion,
        quoteId: chosen.id,
        addressId: chosen.method === 'pickup' ? null : addressId,
      },
      {
        onSuccess: (order) => {
          draft.reset();
          router.replace({ pathname: '/checkout/physical/[id]', params: { id: order.id } });
        },
        onError: (e) => {
          const code = errorCode(e);
          if (code === 'QUOTE_EXPIRED') {
            void queryClient.invalidateQueries({ queryKey: ['cart', 'quotes'] });
            toast.show(errorMessage(e, words.pricesUpdated), 'info');
            return;
          }
          if (code === 'OUT_OF_STOCK' || code === 'STOCK_CHANGED') {
            void queryClient.invalidateQueries({ queryKey: queryKeys.cart });
            toast.show(errorMessage(e), 'error');
            router.back();
            return;
          }
          toast.show(errorMessage(e), 'error');
        },
      },
    );
  }

  let body;
  if (cart.isPending || addresses.isPending) {
    body = (
      <View className="gap-4 px-5 pt-2" testID="checkout-loading">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-16 w-full" />
      </View>
    );
  } else if ((cart.isError && !cart.data) || (addresses.isError && !addresses.data)) {
    const error = cart.error ?? addresses.error;
    const off = !online || isOfflineError(error);
    body = (
      <ErrorState
        variant={off ? 'offline' : 'error'}
        message={off ? undefined : errorMessage(error)}
        onRetry={() => {
          void cart.refetch();
          void addresses.refetch();
        }}
        testID="checkout-error"
      />
    );
  } else if (!cart.data || cart.data.lines.length === 0) {
    body = (
      <EmptyState
        icon="bag-outline"
        title="Your cart is empty"
        actionLabel="Discover"
        onAction={() => router.navigate('/discover')}
        testID="checkout-empty"
      />
    );
  } else {
    const c = cart.data;
    body = (
      <View className="gap-6 px-5 pb-6" testID="checkout-filled">
        <StepProgress step={1} total={2} label={words.stepDelivery} testID="checkout-step" />

        <View className="gap-1" testID="checkout-items">
          <Text className="font-display text-label uppercase text-text-muted">
            {c.store?.name ?? ''} · {words.items(c.itemCount)}
          </Text>
          {c.lines.map((l) => (
            <View key={l.id} className="flex-row items-center justify-between gap-3">
              <Text className="flex-1 text-body-sm text-text" numberOfLines={1}>
                {l.quantity} × {l.title}
                {l.variantLabel ? ` (${l.variantLabel})` : ''}
              </Text>
              <PriceText amountKobo={l.lineTotal.amountKobo} size="sm" />
            </View>
          ))}
          {c.problem ? <InlineNotice tone="warning" message={c.problem} /> : null}
        </View>

        <View className="gap-3" testID="checkout-addresses">
          <Text accessibilityRole="header" className="font-display text-subheading text-text">
            {words.whereTitle}
          </Text>
          {saved.length === 0 ? (
            <Text className="text-body-sm text-text-muted">{words.noAddresses}</Text>
          ) : (
            <View className="gap-2" accessibilityRole="radiogroup">
              {saved.map((a) => (
                <ChoiceRow
                  key={a.id}
                  title={a.name}
                  detail={a.summary}
                  selected={a.id === addressId}
                  onPress={() => draft.setAddress(a.id)}
                  testID={`checkout-address-${a.id}`}
                />
              ))}
            </View>
          )}
          <Button
            label={words.addAddress}
            variant="ghost"
            size="sm"
            className="self-start"
            onPress={() => router.push('/checkout/address')}
            testID="checkout-add-address"
          />
        </View>

        <View className="gap-3" testID="checkout-options">
          <Text accessibilityRole="header" className="font-display text-subheading text-text">
            {words.howTitle}
          </Text>
          {quotes.isPending ? (
            <View className="gap-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </View>
          ) : quotes.isError ? (
            <ErrorState
              variant={!online || isOfflineError(quotes.error) ? 'offline' : 'error'}
              message={errorMessage(quotes.error, words.quotesError)}
              onRetry={() => void quotes.refetch()}
              retrying={quotes.isRefetching}
              testID="checkout-quotes-error"
            />
          ) : (
            <View className="gap-2" accessibilityRole="radiogroup">
              {options.map((q) => (
                <ChoiceRow
                  key={q.id}
                  title={q.label}
                  detail={q.pickup ? `${q.pickup.location} · ${q.pickup.hours}` : q.etaLabel}
                  note={q.available ? null : q.unavailableReason}
                  disabled={!q.available}
                  selected={chosen?.id === q.id}
                  onPress={() => draft.setQuote(q.id)}
                  right={
                    q.available ? (
                      q.fee ? (
                        <PriceText amountKobo={q.fee.amountKobo} size="sm" />
                      ) : (
                        <Text className="text-body-sm text-text">{words.free}</Text>
                      )
                    ) : (
                      <Text className="text-caption text-text-muted">{words.unavailable}</Text>
                    )
                  }
                  testID={`checkout-option-${q.id}`}
                />
              ))}
              {!options.some((q) => q.available) ? (
                <InlineNotice
                  tone="warning"
                  message={words.noOptions}
                  testID="checkout-no-options"
                />
              ) : null}
            </View>
          )}
        </View>
      </View>
    );
  }

  const ready = !!cart.data?.canCheckout && !!chosen;
  return (
    <Screen
      padded={false}
      scroll
      edges={['top', 'bottom']}
      testID="checkout-screen"
      footer={
        cart.data && cart.data.lines.length > 0 ? (
          <Button
            label={words.continue}
            fullWidth
            disabled={!ready}
            loading={create.isPending}
            onPress={onContinue}
            testID="checkout-continue"
          />
        ) : undefined
      }>
      <ItemHeader title={words.title} testID="checkout-header" />
      {body}
    </Screen>
  );
}
