import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, Input } from '@/components';
import { mockDisputes } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

/**
 * Refunds and disputes (F8): the admin panel doesn't exist yet, so Nexa's decisions, bank
 * chargebacks and provider failures are simulated here.
 */
export function DisputeDevTools() {
  const [note, setNote] = useState('Checked the order and the photos.');
  const cases = useQuery({
    queryKey: ['dev', 'open-cases'],
    queryFn: () => mockDisputes!.openCases(),
    enabled: !!mockDisputes,
  });
  const fails = useQuery({
    queryKey: ['dev', 'refund-fails-next'],
    queryFn: () => mockDisputes!.refundFailsNext(),
    enabled: !!mockDisputes,
  });
  if (!mockDisputes) return null;

  async function done(message: string, ok = true) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['dev'] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.disputes }),
      queryClient.invalidateQueries({ queryKey: queryKeys.orders }),
      queryClient.invalidateQueries({ queryKey: queryKeys.library }),
      queryClient.invalidateQueries({ queryKey: queryKeys.libraryAccessAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.earnings }),
    ]);
    toast.show(message, ok ? 'success' : 'info');
  }

  return (
    <Card className="gap-3" testID="dev-disputes">
      <Text className="text-sm font-semibold text-text">Refunds and disputes (F8)</Text>
      <Input label="Admin note" value={note} onChangeText={setNote} testID="dev-admin-note" />
      {(cases.data ?? []).map((c) => (
        <View key={c.id} className="gap-1 border-t border-border pt-2" testID={`dev-case-${c.id}`}>
          <Text className="text-xs text-text">
            {c.title} · {c.kind} · {c.status}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {c.kind === 'request' ? (
              <>
                <Button
                  label="Admin: refund"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    const ok = await mockDisputes!.adminDecide(c.id, 'refund', note);
                    await done(ok ? 'Nexa decided: refund' : 'Not possible now', ok);
                  }}
                  testID={`dev-case-${c.id}-refund`}
                />
                <Button
                  label="Admin: no refund"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    const ok = await mockDisputes!.adminDecide(c.id, 'no_refund', note);
                    await done(ok ? 'Nexa decided: no refund' : 'Not possible now', ok);
                  }}
                  testID={`dev-case-${c.id}-no-refund`}
                />
              </>
            ) : (
              <>
                <Button
                  label="Bank: seller wins"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    await mockDisputes!.resolveChargeback(c.id, 'won');
                    await done('Chargeback closed: seller won');
                  }}
                  testID={`dev-case-${c.id}-won`}
                />
                <Button
                  label="Bank: seller loses"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    await mockDisputes!.resolveChargeback(c.id, 'lost');
                    await done('Chargeback lost: payment reversed');
                  }}
                  testID={`dev-case-${c.id}-lost`}
                />
              </>
            )}
            {c.status === 'refund_failed' ? (
              <Button
                label="Retry refund"
                size="sm"
                variant="secondary"
                onPress={async () => {
                  await mockDisputes!.retryRefund(c.id);
                  await done('Refund retried');
                }}
                testID={`dev-case-${c.id}-retry`}
              />
            ) : null}
          </View>
        </View>
      ))}
      <Button
        label="Simulate chargeback (newest paid order)"
        size="sm"
        variant="secondary"
        onPress={async () => {
          const id = await mockDisputes!.simulateChargeback();
          await done(id ? 'Chargeback opened' : 'No paid order without a case', !!id);
        }}
        testID="dev-chargeback"
      />
      <Button
        label={
          fails.data
            ? 'Next refund fails at the provider: ON'
            : 'Refund failed at provider (next refund)'
        }
        size="sm"
        variant="secondary"
        onPress={async () => {
          await mockDisputes!.setRefundFailsNext(!fails.data);
          await done(fails.data ? 'Provider refunds work again' : 'The next refund will fail');
        }}
        testID="dev-refund-fails"
      />
      <Text className="text-xs text-text-muted">
        Advance time (Earnings, above) also moves the 48-hour seller deadline and the 7-day window.
      </Text>
    </Card>
  );
}
