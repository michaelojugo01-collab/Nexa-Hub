import type { OwnStore, StoreVisibility } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { View } from 'react-native';

import { Button, Card, ListGroup, ListItem, StoreHeader, Text, Toggle } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { storeLinkLabel } from '@/lib/store-links';
import { toast } from '@/stores/toast-store';

import { copy as linkCopy } from '@/features/attribution/copy';
import { copy as disputeCopy } from '@/features/disputes/copy';
import { NeedsAttentionCard } from '@/features/disputes/NeedsAttentionCard';
import { useNeedsAttention } from '@/features/disputes/use-disputes';
import { copy as earningsCopy } from '@/features/earnings/copy';

import { useFeatureFlag } from '@/lib/flags';

import { ownerCopy as eventCopy } from '@/features/events/owner-copy';
import { ownerCopy as campaignCopy } from '@/features/campaigns/owner-copy';
import { copy as challengeCopy } from '@/features/challenges/copy';
import { salesCopy } from '@/features/physical-sales/copy';
import { copy as servicesCopy } from '@/features/services/copy';
import { copy as physicalCopy } from '@/features/physical/copy';
import { copy as reviewCopy } from '@/features/reviews/copy';
import { StoreBadges } from '@/features/reviews/StoreBadges';
import { PayoutReminder } from './PayoutReminder';
import { ShareStoreSheet } from './ShareStoreSheet';
import { useUpdateStore } from './use-update-store';

type Props = { store: OwnStore };

/** One row of the seller hub. */
type Row = {
  id: string;
  icon: ComponentProps<typeof ListItem>['icon'];
  title: string;
  body: string;
  href: string;
  on: boolean;
};

/**
 * The seller hub: Sell, Fans, Grow and Money. A release module's row shows only while its flag is
 * on, and a group with no rows isn't drawn.
 */
export function StoreGroups({ store }: Props) {
  const tips = useFeatureFlag('tips');
  const bundles = useFeatureFlag('bundles');
  const imports = useFeatureFlag('imports');
  const memberships = useFeatureFlag('memberships');
  const physical = useFeatureFlag('physicalProducts');
  const physicalOrders = useFeatureFlag('physicalOrders');
  const whatsapp = useFeatureFlag('whatsappOrderMessages');
  const services = useFeatureFlag('services');
  const challenges = useFeatureFlag('challenges');
  const campaigns = useFeatureFlag('campaigns');
  const events = useFeatureFlag('events');
  const rewards = useFeatureFlag('rewards');
  const reviews = useFeatureFlag('reviews');
  const badges = useFeatureFlag('sellerBadges');
  const links = useFeatureFlag('vendorAnalytics');
  const attention = useNeedsAttention(true).data ?? 0;

  const groups: { id: string; title: string; rows: Row[] }[] = [
    {
      id: 'sell',
      title: 'Sell',
      rows: [
        {
          id: 'orders',
          icon: 'cube-outline',
          title: salesCopy.dashboardTitle,
          body: salesCopy.dashboardBody,
          href: '/seller/orders',
          on: physical && physicalOrders,
        },
        {
          id: 'services',
          icon: 'briefcase-outline',
          title: servicesCopy.sales.title,
          body: servicesCopy.sales.dashboardBody,
          href: '/seller/services',
          on: services,
        },
        {
          id: 'inventory',
          icon: 'file-tray-stacked-outline',
          title: physicalCopy.inventory.dashboardTitle,
          body: physicalCopy.inventory.dashboardBody,
          href: '/seller/inventory',
          on: physical,
        },
        {
          id: 'bundles',
          icon: 'albums-outline',
          title: 'Bundles',
          body: 'Sell several products together',
          href: '/seller/bundles',
          on: bundles,
        },
        {
          id: 'events',
          icon: 'calendar-outline',
          title: eventCopy.title,
          body: eventCopy.dashboardBody,
          href: '/seller/events',
          on: events,
        },
        {
          id: 'whatsapp',
          icon: 'logo-whatsapp',
          title: salesCopy.whatsappRow,
          body: salesCopy.whatsappRowBody,
          href: '/seller/whatsapp',
          on: physical && physicalOrders && whatsapp,
        },
        {
          id: 'imports',
          icon: 'cloud-upload-outline',
          title: 'Move from another platform',
          body: 'Bring your products and customers with a CSV file',
          href: '/seller/imports',
          on: imports,
        },
        {
          // With requests waiting, the card at the top is the way in.
          id: 'requests',
          icon: 'arrow-undo-outline',
          title: disputeCopy.seller.dashboardTitle,
          body: disputeCopy.seller.dashboardBody,
          href: '/seller/requests',
          on: attention === 0,
        },
      ],
    },
    {
      id: 'fans',
      title: 'Fans',
      rows: [
        {
          id: 'memberships',
          icon: 'people-outline',
          title: 'Memberships',
          body: 'Monthly tiers for your biggest fans',
          href: '/seller/memberships',
          on: memberships,
        },
        {
          id: 'tips',
          icon: 'heart-outline',
          title: 'Tips',
          body: 'Tip button and thank-you note',
          href: '/seller/tips',
          on: tips,
        },
        {
          id: 'reviews',
          icon: 'star-outline',
          title: reviewCopy.seller.title,
          body: reviewCopy.seller.dashboardBody,
          href: '/seller/reviews',
          on: reviews,
        },
        {
          id: 'badges',
          icon: 'ribbon-outline',
          title: reviewCopy.badges.title,
          body: reviewCopy.badges.dashboardBody,
          href: '/seller/badges',
          on: badges,
        },
      ],
    },
    {
      id: 'grow',
      title: 'Grow',
      rows: [
        {
          id: 'links',
          icon: 'link-outline',
          title: linkCopy.title,
          body: linkCopy.dashboardBody,
          href: '/seller/links',
          on: links,
        },
        {
          id: 'campaigns',
          icon: 'megaphone-outline',
          title: campaignCopy.title,
          body: campaignCopy.dashboardBody,
          href: '/seller/campaigns',
          on: campaigns,
        },
        {
          id: 'challenges',
          icon: 'trophy-outline',
          title: challengeCopy.title,
          body: challengeCopy.dashboardBody,
          href: '/seller/challenges',
          on: challenges,
        },
        {
          id: 'rewards',
          icon: 'gift-outline',
          title: challengeCopy.rewards.title,
          body: challengeCopy.rewards.dashboardBody,
          href: '/seller/rewards',
          on: rewards,
        },
      ],
    },
    {
      id: 'money',
      title: 'Money',
      rows: [
        {
          id: 'earnings',
          icon: 'cash-outline',
          title: earningsCopy.dashboard.title,
          body: earningsCopy.dashboard.body,
          href: '/seller/earnings',
          on: true,
        },
        {
          id: 'analytics',
          icon: 'bar-chart-outline',
          title: 'Analytics',
          body: 'Sales, buyers, views and what’s working',
          href: '/seller/analytics',
          on: true,
        },
      ],
    },
  ];

  return (
    <View className="gap-6" testID="store-groups">
      {groups.map((g) => (
        <ListGroup key={g.id} title={g.title} testID={`store-group-${g.id}`}>
          {g.rows
            .filter((r) => r.on)
            .map((r) => (
              <ListItem
                key={r.id}
                icon={r.icon}
                title={r.title}
                subtitle={r.body}
                onPress={() => router.push(r.href as never)}
                testID={`dashboard-${r.id}`}
              />
            ))}
        </ListGroup>
      ))}
      <VisibilityCard store={store} />
    </View>
  );
}

/** The top of the seller's Store tab: the store, its actions and anything that needs them. */
export function StoreDashboard({ store }: Props) {
  const [sharing, setSharing] = useState(false);
  return (
    <View className="gap-5" testID="store-dashboard">
      <Card flush>
        <StoreHeader
          name={store.name}
          slug={store.slug}
          location={store.location}
          bio={store.bio}
          avatarUrl={store.avatar?.medium ?? store.avatarUrl}
          coverUrl={store.banner?.medium ?? store.coverUrl}
          followerCount={store.followerCount}
          productCount={store.productCount}
          verified={store.verified}
          badges={store.badges ? <StoreBadges badges={store.badges} /> : undefined}
          className="pb-4"
          testID="dashboard-header"
        />
      </Card>

      <View className="flex-row gap-2">
        <Button
          label="Edit store"
          variant="secondary"
          size="sm"
          onPress={() => router.push('/seller/edit')}
          className="flex-1"
          testID="dashboard-edit"
        />
        <Button
          label="Share store"
          variant="secondary"
          size="sm"
          onPress={() => setSharing(true)}
          className="flex-1"
          testID="dashboard-share"
        />
      </View>
      <Button
        label="View as buyer"
        variant="ghost"
        size="sm"
        onPress={() =>
          router.push({ pathname: '/store/[slug]', params: { slug: store.slug, as: 'buyer' } })
        }
        testID="dashboard-view-as-buyer"
      />

      <PayoutReminder />

      <NeedsAttentionCard />

      <ShareStoreSheet visible={sharing} onClose={() => setSharing(false)} store={store} />
    </View>
  );
}

/** Who can see the store. */
function VisibilityCard({ store }: Props) {
  const update = useUpdateStore();
  const isPublic = store.visibility === 'public';

  function setVisibility(visibility: StoreVisibility) {
    update.mutate(
      { visibility },
      {
        onSuccess: (saved) =>
          toast.show(
            saved.visibility === 'public' ? 'Your store is public' : 'Your store is private',
            'success',
          ),
        onError: (error) =>
          toast.show(
            isOfflineError(error)
              ? 'You’re offline. Try again when you’re connected.'
              : errorMessage(error),
            'error',
          ),
      },
    );
  }

  return (
    <Card className="gap-2">
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1">
          <Text className="text-base font-display text-text">
            {isPublic ? 'Public' : 'Private'}
          </Text>
          <Text className="text-xs text-text-muted">{storeLinkLabel(store.slug)}</Text>
        </View>
        <Toggle
          value={isPublic}
          disabled={update.isPending}
          onValueChange={(on) => setVisibility(on ? 'public' : 'private')}
          accessibilityLabel="Store is public"
          accessibilityHint="Turn off to make your store private"
          testID="dashboard-visibility"
        />
      </View>
      <Text className="text-sm text-text-muted" testID="dashboard-visibility-help">
        {isPublic
          ? 'Anyone can see your store, and it can show up in search and Discover.'
          : 'Only you can see your store. It’s hidden from search and Discover, and your link says it’s private. Nothing is deleted.'}
      </Text>
    </Card>
  );
}
