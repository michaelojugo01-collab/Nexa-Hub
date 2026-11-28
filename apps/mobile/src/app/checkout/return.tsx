import { Redirect, useLocalSearchParams } from 'expo-router';

/**
 * nexahub://checkout/return?order=… — the provider's redirect, when it arrives as a link
 * instead of ending the in-app browser session. It proves nothing: go and ask the server.
 */
export default function CheckoutReturn() {
  const { order } = useLocalSearchParams<{ order?: string }>();
  if (!order) return <Redirect href="/orders" />;
  return (
    <Redirect href={{ pathname: '/orders/[id]/status', params: { id: order, via: 'redirect' } }} />
  );
}
