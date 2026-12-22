import Ionicons from '@expo/vector-icons/Ionicons';
import type { OwnStore, StoreVisibility } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, StoreHeader, Text, Toggle } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { storeLinkLabel } from '@/lib/store-links';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { NeedsAttentionCard } from '@/features/disputes/NeedsAttentionCard';
import { copy as earningsCopy } from '@/features/earnings/copy';

import { useFeatureFlag } from '@/lib/flags';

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

/**
 * R1, R2 and R3 on the dashboard: announcements, the checklist and links to Tips, Bundles and
 * Imports, each only
 * while its flag is on (with every flag off the dashboard is exactly as before).
 */
function ReleaseModuleCards() {
  const { colors } = useTheme();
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
  const rewards = useFeatureFlag('rewards');
  const reviews = useFeatureFlag('reviews');
  const badges = useFeatureFlag('sellerBadges');
  const any =
    tips ||
    bundles ||
    imports ||
    memberships ||
    physical ||
    challenges ||
    campaigns ||
    rewards ||
    reviews ||
    badges ||
    services;
  if (!any) return null;
  const link = (
    path:
      | '/seller/tips'
      | '/seller/bundles'
      | '/seller/imports'
      | '/seller/memberships'
      | '/seller/inventory'
      | '/seller/orders'
      | '/seller/services'
      | '/seller/whatsapp'
      | '/seller/challenges'
      | '/seller/campaigns'
      | '/seller/rewards'
      | '/seller/reviews'
      | '/seller/badges',
    title: string,
    body: string,
    id: string,
  ) => (
    <Card onPress={() => router.push(path as never)} accessibilityLabel={title} testID={id}>
      <View className="flex-row items-center justify-between">
        <View className="flex-1">
          <Text className="text-base font-display text-text">{title}</Text>
          <Text className="text-sm text-text-muted">{body}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
    </Card>
  );
  return (
    <>
      {reviews
        ? link(
            '/seller/reviews',
            reviewCopy.seller.title,
            reviewCopy.seller.dashboardBody,
            'dashboard-reviews',
          )
        : null}
      {badges
        ? link(
            '/seller/badges',
            reviewCopy.badges.title,
            reviewCopy.badges.dashboardBody,
            'dashboard-badges',
          )
        : null}
      {tips
        ? link('/seller/tips', 'Tips', 'Tip button and thank-you note', 'dashboard-tips')
        : null}
      {memberships
        ? link(
            '/seller/memberships',
            'Memberships',
            'Monthly tiers for your biggest fans',
            'dashboard-memberships',
          )
        : null}
      {services
        ? link(
            '/seller/services',
            servicesCopy.sales.title,
            servicesCopy.sales.dashboardBody,
            'dashboard-services',
          )
        : null}
      {physical && physicalOrders
        ? link(
            '/seller/orders',
            salesCopy.dashboardTitle,
            salesCopy.dashboardBody,
            'dashboard-orders',
          )
        : null}
      {physical && physicalOrders && whatsapp
        ? link(
            '/seller/whatsapp',
            salesCopy.whatsappRow,
            salesCopy.whatsappRowBody,
            'dashboard-whatsapp',
          )
        : null}
      {physical
        ? link(
            '/seller/inventory',
            physicalCopy.inventory.dashboardTitle,
            physicalCopy.inventory.dashboardBody,
            'dashboard-inventory',
          )
        : null}
      {campaigns
        ? link(
            '/seller/campaigns',
            campaignCopy.title,
            campaignCopy.dashboardBody,
            'dashboard-campaigns',
          )
        : null}
      {challenges
        ? link(
            '/seller/challenges',
            challengeCopy.title,
            challengeCopy.dashboardBody,
            'dashboard-challenges',
          )
        : rewards
          ? link(
              '/seller/rewards',
              challengeCopy.rewards.title,
              challengeCopy.rewards.dashboardBody,
              'dashboard-rewards',
            )
          : null}
      {bundles
        ? link('/seller/bundles', 'Bundles', 'Sell several products together', 'dashboard-bundles')
        : null}
      {imports
        ? link(
            '/seller/imports',
            'Move from another platform',
            'Bring your products and customers with a CSV file',
            'dashboard-imports',
          )
        : null}
    </>
  );
}

/** Seller's home for their store (Create/Store tab). */
export function StoreDashboard({ store }: Props) {
  const { colors } = useTheme();
  const [sharing, setSharing] = useState(false);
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

      <ReleaseModuleCards />

      <Card
        onPress={() => router.push('/seller/analytics')}
        accessibilityLabel="Analytics"
        testID="dashboard-analytics">
        <View className="flex-row items-center justify-between">
          <View>
            <Text className="text-base font-display text-text">Analytics</Text>
            <Text className="text-sm text-text-muted">Sales, buyers, views and what’s working</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
      </Card>

      <Card
        onPress={() => router.push('/seller/earnings')}
        accessibilityLabel={earningsCopy.dashboard.title}
        testID="dashboard-earnings">
        <View className="flex-row items-center justify-between">
          <View>
            <Text className="text-base font-display text-text">{earningsCopy.dashboard.title}</Text>
            <Text className="text-sm text-text-muted">{earningsCopy.dashboard.body}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
      </Card>

      <View className="flex-row gap-3" testID="dashboard-stats">
        <Card className="flex-1 gap-1">
          <Text className="text-2xl font-display text-text">{store.followerCount}</Text>
          <Text className="text-sm text-text-muted">Followers</Text>
        </Card>
        <Card className="flex-1 gap-1">
          <Text className="text-2xl font-display text-text">{store.productCount}</Text>
          <Text className="text-sm text-text-muted">Products</Text>
        </Card>
      </View>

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
            ? 'Anyone with your link can see your store, and it can appear in search and Discover.'
            : 'Private: only you can see your store. Your link shows “This store is private”, and the store is hidden from search and Discover. Nothing is deleted.'}
        </Text>
      </Card>

      <ShareStoreSheet visible={sharing} onClose={() => setSharing(false)} store={store} />
    </View>
  );
}
