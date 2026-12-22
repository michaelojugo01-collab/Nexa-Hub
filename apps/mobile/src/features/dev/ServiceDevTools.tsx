import { seedServiceOrders } from '@nexa/mocks';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { mockOrders, mockServer, mockServices } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

/**
 * R9 tools (Dev settings, mock only): the flags, sample orders for Chidi (buyer) and Adaeze
 * (seller) at every stage, and what the buyer does with a delivery. "Advance time" in Earnings
 * moves the due dates and the 72-hour approval too.
 */
export function ServiceDevTools() {
  const list = useQuery({
    queryKey: ['dev', 'service-orders'],
    queryFn: () => mockServices!.devOrders(),
    enabled: !!mockServices,
    staleTime: 0,
  });
  if (!mockServices || !mockOrders || !mockServer) return null;

  async function after(message: string) {
    await list.refetch();
    await queryClient.invalidateQueries({ queryKey: queryKeys.serviceSalesAll });
    await queryClient.invalidateQueries({ queryKey: queryKeys.orders });
    await queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
    toast.show(message, 'success');
  }

  return (
    <Card flush className="px-4" testID="dev-services">
      <Text className="pt-3 text-sm font-display text-text">Services and escrow (R9)</Text>
      <FlagToggle
        flag="services"
        title="Flag: services"
        subtitle="Service listings, orders held in escrow, the seller's Service orders"
      />
      <FlagToggle
        flag="retainers"
        title="Flag: retainers"
        subtitle="Monthly retainer packages (Part B, needs services and memberships)"
      />
      <View className="gap-3 py-3">
        <Button
          label="Add sample orders (Chidi buys from Adaeze)"
          size="sm"
          variant="secondary"
          onPress={async () => {
            await seedServiceOrders({
              auth: mockServer!,
              orders: mockOrders!,
              services: mockServices!,
            });
            await after('Sample service orders are ready');
          }}
          testID="dev-services-seed"
        />
        {list.data?.map((o) => (
          <View key={o.orderId} className="gap-1" testID={`dev-service-${o.orderId}`}>
            <Text className="text-sm text-text">
              {o.title} · {o.packageName}
            </Text>
            <Text className="text-xs text-text-muted">
              {o.stage} · {o.money}
            </Text>
            {o.stage === 'in_progress' || o.stage === 'revision' ? (
              <Button
                label="Make it late"
                size="sm"
                variant="secondary"
                onPress={async () => {
                  await mockServices!.devMakeLate(o.orderId);
                  await after('Late: the buyer can cancel now');
                }}
                testID={`dev-service-${o.orderId}-late`}
              />
            ) : null}
            {o.stage === 'needs_requirements' ? (
              <Button
                label="7 days with no brief"
                size="sm"
                variant="secondary"
                onPress={async () => {
                  await mockServices!.devNoBrief(o.orderId);
                  await after('The seller can cancel now');
                }}
                testID={`dev-service-${o.orderId}-no-brief`}
              />
            ) : null}
            {o.stage === 'delivered' ? (
              <View className="flex-row flex-wrap gap-2">
                <Button
                  label="Buyer approves"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    await mockServices!.devApprove(o.orderId);
                    await after('Approved: the money was released');
                  }}
                  testID={`dev-service-${o.orderId}-approve`}
                />
                <Button
                  label="Buyer stays silent"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    await mockServices!.devStaySilent(o.orderId);
                    await after('72 hours passed: approved automatically');
                  }}
                  testID={`dev-service-${o.orderId}-silent`}
                />
                <Button
                  label="Use all changes"
                  size="sm"
                  variant="secondary"
                  onPress={async () => {
                    await mockServices!.devUseAllRevisions(o.orderId);
                    await after('No changes left on this order');
                  }}
                  testID={`dev-service-${o.orderId}-revisions`}
                />
              </View>
            ) : null}
          </View>
        ))}
      </View>
    </Card>
  );
}
