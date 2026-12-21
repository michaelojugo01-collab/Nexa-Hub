import { seedPhysicalOrders } from '@nexa/mocks';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { mockOrders, mockPhysicalOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

/**
 * R5 tools (Dev settings, mock only): the three flags, sample orders for Chidi (buyer) and
 * Adaeze (seller) at every stage, and "Expire hold" on an unpaid order. "Advance time" in
 * Earnings moves the accept window, the reminder and auto-confirm.
 */
export function PhysicalOrderDevTools() {
  const list = useQuery({
    queryKey: ['dev', 'physical-orders'],
    queryFn: () => mockPhysicalOrders!.devOrders(),
    enabled: !!mockPhysicalOrders,
    staleTime: 0,
  });
  if (!mockPhysicalOrders || !mockOrders || !mockServer) return null;

  async function after(message: string) {
    await list.refetch();
    await queryClient.invalidateQueries({ queryKey: queryKeys.physicalSalesAll });
    await queryClient.invalidateQueries({ queryKey: queryKeys.cart });
    await queryClient.invalidateQueries({ queryKey: queryKeys.orders });
    toast.show(message, 'success');
  }

  return (
    <Card flush className="px-4" testID="dev-physical-orders">
      <Text className="pt-3 text-sm font-display text-text">Physical orders (R5)</Text>
      <FlagToggle
        flag="physicalOrders"
        title="Flag: physicalOrders"
        subtitle="Cart, checkout, tracking, the seller's Orders (needs physicalProducts)"
      />
      <FlagToggle
        flag="courierDelivery"
        title="Flag: courierDelivery"
        subtitle="Courier booking (Part B; the mock refuses bookings for now)"
      />
      <FlagToggle
        flag="whatsappOrderMessages"
        title="Flag: whatsappOrderMessages"
        subtitle="WhatsApp order updates (Part B)"
      />
      <View className="gap-3 py-3">
        <Button
          label="Add sample orders (Chidi buys from Adaeze)"
          size="sm"
          variant="secondary"
          onPress={async () => {
            const { added } = await seedPhysicalOrders({
              auth: mockServer!,
              orders: mockOrders!,
              physicalOrders: mockPhysicalOrders!,
            });
            await after(added ? `Added ${added} sample orders` : 'Sample orders already there');
          }}
          testID="dev-physical-seed"
        />
        {list.data?.map((o) => (
          <View key={o.id} className="gap-1" testID={`dev-physical-${o.id}`}>
            <Text className="text-sm text-text">
              {o.number} · {o.title}
            </Text>
            <Text className="text-xs text-text-muted">
              {o.storeSlug} · {o.state} · {o.stage}
            </Text>
            {o.state === 'pending' ? (
              <Button
                label="Expire hold"
                size="sm"
                variant="secondary"
                onPress={async () => {
                  await mockPhysicalOrders!.devExpireHold(o.id);
                  await after('Hold expired');
                }}
                testID={`dev-physical-${o.id}-expire`}
              />
            ) : null}
          </View>
        ))}
      </View>
    </Card>
  );
}
