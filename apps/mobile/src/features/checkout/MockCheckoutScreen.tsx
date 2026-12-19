import Ionicons from '@expo/vector-icons/Ionicons';
import type { MockCheckoutOutcome } from '@nexa/mocks';
import { formatKobo } from '@nexa/ui';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { Screen, Text } from '@/components';
import { mockMemberships, mockOrders } from '@/lib/api/client';
import { config } from '@/lib/config';
import { useMockControl } from '@/mocks/mock-control';
import { useTheme } from '@/theme/ThemeProvider';

import { methodWords } from './order-ui';
import { finishMockCheckout } from './payment-browser';

/**
 * MOCK CHECKOUT (mock mode only): stands in for the provider's hosted page. The buyer picks an
 * outcome; the mock "provider" records it and sends its events to the mock server's webhook
 * handler. Then this screen ends like the browser would: with a redirect to the app's return
 * URL, or closed without one. The app never trusts that: it always asks the server next.
 */
const outcomes: { key: MockCheckoutOutcome; title: string; detail: string }[] = [
  { key: 'card_success', title: 'Card: success', detail: 'Paid, then back to the app' },
  {
    key: 'card_insufficient_funds',
    title: 'Card: failed (insufficient funds)',
    detail: 'The bank declines',
  },
  { key: 'cancelled', title: 'Cancel payment', detail: 'The buyer cancels on this page' },
  {
    key: 'transfer_confirms',
    title: 'Transfer / USSD: pending, then confirmed',
    detail: 'Money arrives after the set delay',
  },
  {
    key: 'transfer_never_confirms',
    title: 'Transfer / USSD: never confirms',
    detail: 'Stays pending until it expires (30 min)',
  },
  {
    key: 'success_then_close',
    title: 'Success, but close before the redirect',
    detail: 'Paid; the browser closes with no redirect',
  },
  {
    key: 'duplicate_events',
    title: 'Success with duplicate, out-of-order events',
    detail: 'Many repeated webhooks: still one order, one item',
  },
];

export function MockCheckoutScreen() {
  const { url } = useLocalSearchParams<{ url: string }>();
  // R3: the provider's hosted "update your card" page (no payment, no card details in the app).
  const card = /\/card\/([^/?#]+)/.exec(url ?? '')?.[1];
  return card ? <MockCardPage subscriptionId={card} /> : <MockPaymentPage />;
}

function MockCardPage({ subscriptionId }: { subscriptionId: string }) {
  const { colors } = useTheme();
  const { returnUrl } = useLocalSearchParams<{ returnUrl: string }>();
  const [busy, setBusy] = useState(false);
  const finished = useRef(false);

  function end(status: string | null, { navigate = true } = {}) {
    if (finished.current) return;
    finished.current = true;
    if (navigate && router.canGoBack()) router.back();
    finishMockCheckout(
      status ? { type: 'redirect', url: `${returnUrl}&status=${status}` } : { type: 'closed' },
    );
  }
  useEffect(() => () => end(null, { navigate: false }), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (busy) return;
    setBusy(true);
    await mockMemberships!.completeCardUpdate(subscriptionId, true);
    end('saved');
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="mock-checkout">
      <View className="flex-row items-center gap-3 border-b border-border px-5 py-2">
        <Pressable
          onPress={() => end(null)}
          accessibilityRole="button"
          accessibilityLabel="Close the card page"
          hitSlop={12}
          testID="mock-checkout-close">
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
        <Text className="flex-1 text-xs text-text-muted" numberOfLines={1}>
          checkout.mock.nexahub.app
        </Text>
      </View>
      <ScrollView contentContainerClassName="gap-4 px-5 pt-4 pb-10">
        <View className="rounded-md bg-warning-bg px-3 py-2" testID="mock-checkout-banner">
          <Text className="text-sm font-display text-warning">MOCK CARD PAGE</Text>
          <Text className="text-xs text-warning">
            Not a real card. Development only. The provider keeps the card; the app never sees it.
          </Text>
        </View>
        <Pressable
          onPress={() => void save()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Save a new card"
          testID="mock-card-save"
          className="rounded-md border border-border px-3 py-3 active:bg-surface-muted">
          <Text className="text-sm font-display text-text">Save a new card (ending 1881)</Text>
          <Text className="text-xs text-text-muted">
            A renewal that is due is charged to it straight away
          </Text>
        </Pressable>
        <Text className="text-xs text-text-muted">Closing with × keeps the old card.</Text>
      </ScrollView>
    </Screen>
  );
}

function MockPaymentPage() {
  const { colors } = useTheme();
  const { url, returnUrl } = useLocalSearchParams<{ url: string; returnUrl: string }>();
  const fast = useMockControl((s) => s.fastTransfers);
  const [busy, setBusy] = useState<MockCheckoutOutcome | null>(null);
  const finished = useRef(false);
  const info = useQuery({
    queryKey: ['mock-checkout', url],
    queryFn: () => mockOrders!.paymentForCheckout(url ?? ''),
    enabled: !!mockOrders,
    gcTime: 0,
  });

  /** Ends the "browser". `redirect` = the provider's claimed status in the return URL. */
  function end(redirect: string | null, { navigate = true } = {}) {
    if (finished.current) return;
    finished.current = true;
    if (navigate && router.canGoBack()) router.back();
    finishMockCheckout(
      redirect ? { type: 'redirect', url: `${returnUrl}&status=${redirect}` } : { type: 'closed' },
    );
  }

  // Leaving this screen any other way (Android back, swipe) = closing the browser.
  useEffect(() => () => end(null, { navigate: false }), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function choose(outcome: MockCheckoutOutcome) {
    if (!info.data || busy) return;
    setBusy(outcome);
    const { redirect } = await mockOrders!.simulateCheckout(info.data.paymentId, outcome);
    end(redirect);
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="mock-checkout">
      <View className="flex-row items-center gap-3 border-b border-border px-5 py-2">
        <Pressable
          onPress={() => end(null)}
          accessibilityRole="button"
          accessibilityLabel="Close the checkout"
          hitSlop={12}
          testID="mock-checkout-close">
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
        <Text className="flex-1 text-xs text-text-muted" numberOfLines={1}>
          checkout.mock.nexahub.app
        </Text>
      </View>
      <ScrollView contentContainerClassName="gap-4 px-5 pt-4 pb-10">
        <View className="rounded-md bg-warning-bg px-3 py-2" testID="mock-checkout-banner">
          <Text className="text-sm font-display text-warning">MOCK CHECKOUT</Text>
          <Text className="text-xs text-warning">
            Not a real payment. Development only. Pick what the payment provider does.
          </Text>
        </View>
        {info.data ? (
          <View className="gap-1">
            <Text className="text-2xl font-display text-text" testID="mock-checkout-amount">
              {formatKobo(info.data.amount.amountKobo)}
            </Text>
            <Text className="text-sm text-text">{info.data.title}</Text>
            <Text className="text-xs text-text-muted">
              {info.data.storeName} · {methodWords[info.data.method].label} · Ref{' '}
              {info.data.reference}
            </Text>
          </View>
        ) : info.isPending ? (
          <ActivityIndicator />
        ) : (
          <Text className="text-sm text-error">Unknown checkout.</Text>
        )}
        <View className="gap-2">
          {outcomes.map((o) => (
            <Pressable
              key={o.key}
              onPress={() => void choose(o.key)}
              disabled={!info.data || !!busy}
              accessibilityRole="button"
              accessibilityLabel={o.title}
              testID={`mock-checkout-${o.key}`}
              className="rounded-md border border-border px-3 py-3 active:bg-surface-muted">
              <Text className="text-sm font-display text-text">{o.title}</Text>
              <Text className="text-xs text-text-muted">
                {o.key === 'transfer_confirms'
                  ? `Confirms after ${fast ? 15 : config.mockTransferConfirmSec} s`
                  : o.detail}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text className="text-xs text-text-muted">
          Closing with × is like closing the browser without paying.
        </Text>
      </ScrollView>
    </Screen>
  );
}
