import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components';
import { errorMessage } from '@/lib/api/error-message';

import { canSimulatePurchase, simulatePurchase } from './use-simulate-purchase';

/** Dev builds in mock mode only: grants the product and opens it (until checkout, F6). */
export function SimulatePurchaseButton({ productId }: { productId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!canSimulatePurchase) return null;
  return (
    <View className="gap-1 rounded-md border border-border p-3" testID="simulate-purchase">
      <Text className="text-xs text-text-muted">Dev only · no payment</Text>
      <Button
        label="Simulate purchase (dev)"
        variant="secondary"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          setError(null);
          try {
            await simulatePurchase(productId);
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
        testID="simulate-purchase-button"
      />
      {error ? <Text className="text-xs text-error">{errorMessage(error)}</Text> : null}
    </View>
  );
}
