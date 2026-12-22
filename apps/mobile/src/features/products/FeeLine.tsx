import { formatKobo } from '@nexa/ui';

import { Text } from '@/components';
import { useOnline } from '@/lib/use-online';

import { useFeePreview } from './use-fee-preview';

/** "You'll receive about ₦X per sale": the server's number, never computed here. */
export function FeeLine({
  priceKobo,
  suffix = 'per sale',
}: {
  priceKobo: number | null;
  suffix?: string;
}) {
  const online = useOnline();
  const fee = useFeePreview(priceKobo);
  if (priceKobo === null || priceKobo <= 0) return null;
  let text: string;
  if (!online) text = 'We’ll show what you receive when you’re online.';
  else if (fee.isError) text = 'Couldn’t work out what you receive. Try again in a moment.';
  else if (!fee.data || fee.data.price.amountKobo !== priceKobo)
    text = 'Working out what you receive…';
  else
    text = `You’ll receive about ${formatKobo(fee.data.youReceive.amountKobo)} ${suffix} (fee: ${fee.data.label}).`;
  return (
    <Text className="text-sm text-text-muted" accessibilityLiveRegion="polite" testID="product-fee">
      {text}
    </Text>
  );
}
