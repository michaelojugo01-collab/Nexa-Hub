import { useState } from 'react';
import { View } from 'react-native';

import { Button, Text } from '@/components';
import { errorMessage } from '@/lib/api/error-message';

import { canSimulatePurchase, simulatePurchase } from './use-simulate-purchase';

/**
 * Dev settings only (mock mode): grants a product without checkout and opens it. Not on the
 * product page any more since F6: buyers use Buy → Pay.
 */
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
