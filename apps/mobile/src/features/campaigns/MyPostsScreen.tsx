import type { CampaignSubmission } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Card, EmptyState, Screen, SegmentedControl, Text } from '@/components';
import { GuestGate } from '@/features/guest/GuestGate';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useFeatureFlag } from '@/lib/flags';

import { PagedList, PostBadge } from './campaign-ui';
import { copy } from './copy';
import { useMySubmissions, useSignedIn } from './use-campaigns';

const words = copy.posts;

function PostCard({ post: p }: { post: CampaignSubmission }) {
  const testID = `post-${p.id}`;
  return (
    <Card
      onPress={() => router.push({ pathname: '/campaigns/posts/[id]', params: { id: p.id } })}
      accessibilityLabel={`${p.campaign.title}, ${p.stateLabel}, ${p.stateLine}`}
      className="mx-5 mb-3 gap-3"
      testID={testID}>
      <View className="items-start">
        <PostBadge state={p.state} label={p.stateLabel} testID={`${testID}-state`} />
      </View>
      <View className="gap-1">
        <Text variant="subheading" className="text-text" numberOfLines={2}>
          {p.campaign.title}
        </Text>
        <Text className="text-body-sm text-text-muted" numberOfLines={1}>
          @{p.account.handle} · {p.account.platformLabel}
        </Text>
      </View>
      {p.views ? (
        <Text className="text-body-sm text-text" testID={`${testID}-views`}>
          {p.views.label}
          {p.views.estimated ? ` · ${copy.estimated}` : ''}
        </Text>
      ) : null}
      <Text className="text-body-sm text-text-muted">{p.stateLine}</Text>
    </Card>
  );
}

/** /campaigns/posts (R14): everything I submitted, and where each one is. */
export function MyPostsScreen() {
  const on = useFeatureFlag('campaigns');
  const signedIn = useSignedIn();
  const [tab, setTab] = useState<'active' | 'done'>('active');
  const posts = useMySubmissions(tab);
  if (on && !signedIn) {
    return <GuestGate reason="campaign" returnTo="/campaigns/posts" testID="guest-posts" />;
  }
  return (
    <Screen padded={false} edges={['top']} testID="my-posts-screen">
      <ItemHeader title={words.title} testID="my-posts-header" />
      {!on ? (
        <EmptyState icon="megaphone-outline" title={copy.off} testID="my-posts-off" />
      ) : (
        <PagedList
          query={posts}
          testID="my-posts"
          header={
            <View className="px-5 py-4">
              <SegmentedControl
                options={[
                  { value: 'active', label: words.tabs.active },
                  { value: 'done', label: words.tabs.done },
                ]}
                value={tab}
                onChange={setTab}
                testID="my-posts-tabs"
              />
            </View>
          }
          empty={
            <EmptyState
              icon="film-outline"
              title={words.empty[tab][0]}
              description={words.empty[tab][1]}
              actionLabel={tab === 'active' ? words.find : undefined}
              onAction={tab === 'active' ? () => router.navigate('/campaigns') : undefined}
              testID="my-posts-empty"
            />
          }
          renderItem={(p) => <PostCard post={p} />}
        />
      )}
    </Screen>
  );
}
