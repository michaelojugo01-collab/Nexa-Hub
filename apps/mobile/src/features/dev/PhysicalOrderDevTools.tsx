import { seedPhysicalOrders } from '@nexa/mocks';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { mockDisputes, mockOrders, mockPhysicalOrders, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

/**
 * R5 tools (Dev settings, mock only): the three flags, sample orders for Chidi (buyer) and
 * Adaeze (seller) at every stage, and "Expire hold" on an unpaid order. Part B: the courier
 * going down, a failed booking, the next tracking step, return to sender, WhatsApp down. "Advance time" in
 * Earnings moves the accept window, the reminder and auto-confirm.
 */
export function PhysicalOrderDevTools() {
  const list = useQuery({
    queryKey: ['dev', 'physical-orders'],
    queryFn: () => mockPhysicalOrders!.devOrders(),
    enabled: !!mockPhysicalOrders,
    staleTime: 0,
  });
  // Part B: the pretend courier and WhatsApp providers.
  const providers = useQuery({
    queryKey: ['dev', 'physical-providers'],
    queryFn: async () => ({
      courierDown: mockPhysicalOrders!.courierDown(),
      whatsappDown: await mockPhysicalOrders!.whatsappDown(),
    }),
    enabled: !!mockPhysicalOrders,
    staleTime: 0,
  });
  if (!mockPhysicalOrders || !mockOrders || !mockServer) return null;

  async function after(message: string) {
    await list.refetch();
    await providers.refetch();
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
        subtitle="Courier quotes at checkout and booking by the seller (Part B, Mock Express)"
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
              disputes: mockDisputes ?? undefined,
            });
            await after(added ? `Added ${added} sample orders` : 'Sample orders already there');
          }}
          testID="dev-physical-seed"
        />
        <Button
          label={
            providers.data?.courierDown ? 'Courier is down: bring it back' : 'Courier: go down'
          }
          size="sm"
          variant="secondary"
          onPress={async () => {
            const down = !providers.data?.courierDown;
            mockPhysicalOrders!.devSetCourierDown(down);
            await after(down ? 'Mock Express is down' : 'Mock Express is back');
          }}
          testID="dev-physical-courier-down"
        />
        <Button
          label="Courier: fail the next booking"
          size="sm"
          variant="secondary"
          onPress={async () => {
            mockPhysicalOrders!.devFailNextBooking();
            await after('The next booking will fail');
          }}
          testID="dev-physical-fail-booking"
        />
        <Button
          label={
            providers.data?.whatsappDown ? 'WhatsApp is down: bring it back' : 'WhatsApp: go down'
          }
          size="sm"
          variant="secondary"
          onPress={async () => {
            const down = !providers.data?.whatsappDown;
            await mockPhysicalOrders!.devSetWhatsappDown(down);
            await after(down ? 'WhatsApp messages will fail' : 'WhatsApp is back');
          }}
          testID="dev-physical-whatsapp-down"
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
            {o.courierBooked ? (
              <View className="flex-row gap-2">
                <Button
                  label="Courier: next step"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    const moved = await mockPhysicalOrders!.devCourierNext(o.id);
                    await after(moved ? 'Courier moved on' : 'No more steps');
                  }}
                  testID={`dev-physical-${o.id}-courier-next`}
                />
                <Button
                  label="Return to sender"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    await mockPhysicalOrders!.devReturnToSender(o.id);
                    await after('Returned to the seller; buyer refunded');
                  }}
                  testID={`dev-physical-${o.id}-return-to-sender`}
                />
              </View>
            ) : null}
          </View>
        ))}
      </View>
    </Card>
  );
}
