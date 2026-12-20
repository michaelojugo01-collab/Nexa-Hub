import type { Order } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Celebration, Text } from '@/components';

import { copy } from './copy';

/**
 * R3: a membership payment went through (the server says the order is fulfilled). Joining gets
 * the purchase moment; a renewal paid with Pay now or an upgrade gets the same check with
 * plainer words. Amounts and names are the server's.
 */
export function MembershipWelcome({ order }: { order: Order }) {
  const s = order.subscription;
  const first = s?.kind === 'first';
  return (
    <View className="flex-1 justify-between pb-4">
      <View className="gap-3 px-6 pt-6" testID="membership-success">
        <Celebration
          place="purchase-success"
          headline={first ? copy.welcome.headline : copy.welcome.paidHeadline}
          testID="membership-success-moment"
        />
        <Text className="text-center font-display text-subheading text-text">
          {s
            ? first
              ? copy.welcome.title(s.storeName, s.tierName)
              : copy.welcome.renewed(s.storeName)
            : ''}
        </Text>
        <Text className="text-center text-body-sm text-text-muted">
          {formatKobo(order.price.amountKobo)}
          {first ? ` · ${copy.welcome.body}` : ''}
        </Text>
      </View>
      <View className="gap-3 px-5">
        {first && s ? (
          // Straight to what they joined for: the creator's posts, members-only ones unlocked.
          <Button
            label={copy.welcome.posts}
            onPress={() =>
              router.replace({
                pathname: '/store/[slug]',
                params: { slug: s.storeSlug, tab: 'posts' },
              })
            }
            fullWidth
            testID="membership-success-posts"
          />
        ) : null}
        <Button
          label={copy.welcome.manage}
          variant={first ? 'secondary' : 'primary'}
          onPress={() =>
            s
              ? router.replace({ pathname: '/memberships/[id]', params: { id: s.subscriptionId } })
              : router.replace('/library')
          }
          fullWidth
          testID="membership-success-manage"
        />
        {first ? null : (
          <Button
            label={copy.welcome.store}
            variant="secondary"
            onPress={() =>
              s
                ? router.replace({ pathname: '/store/[slug]', params: { slug: s.storeSlug } })
                : router.replace('/')
            }
            fullWidth
            testID="membership-success-store"
          />
        )}
        <Button
          label="View receipt"
          variant="ghost"
          onPress={() => router.push(`/orders/${order.id}/receipt`)}
          fullWidth
          testID="membership-success-receipt"
        />
      </View>
    </View>
  );
}
