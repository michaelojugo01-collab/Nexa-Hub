import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { mockDiscovery, mockProducts } from '@/lib/api/client';
import { useState } from 'react';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { config } from '@/lib/config';
import { useFeatureFlag, useFlagOverrides, type FlagKey } from '@/lib/flags';
import { useMockControl, type MockNetwork } from '@/mocks/mock-control';
import { toast } from '@/stores/toast-store';

import { Toggle } from './Toggle';

const NETWORKS: { value: MockNetwork; label: string }[] = [
  { value: 'default', label: `Default (${config.mockDelayMs} ms)` },
  { value: 'fast', label: 'Fast (50 ms)' },
  { value: '3g', label: '3G (450–750 ms)' },
  { value: 'slow', label: 'Slow (2.5 s)' },
];

export function FlagToggle({
  flag,
  title,
  subtitle,
}: {
  flag: FlagKey;
  title: string;
  subtitle: string;
}) {
  const value = useFeatureFlag(flag);
  const set = useFlagOverrides((s) => s.setOverride);
  return (
    <Toggle
      title={title}
      subtitle={subtitle}
      value={value}
      onChange={(v) => set(flag, v)}
      testID={`dev-flag-${flag}`}
    />
  );
}

const FEED_MODES = [
  { value: 'normal', label: 'Normal' },
  { value: 'fallback', label: 'Trending fallback' },
  { value: 'unavailable', label: 'Unavailable' },
] as const;

/** R10: how the mock feed answers (to see the fallback states), and a slow feed. */
function FeedDevTools() {
  const [mode, setMode] = useState(mockDiscovery?.feedMode ?? 'normal');
  const [slow, setSlow] = useState((mockDiscovery?.feedLatencyMs ?? 0) > 0);
  if (!mockDiscovery) return null;
  const refresh = () => void queryClient.resetQueries({ queryKey: queryKeys.feedAll });
  return (
    <View testID="dev-feed-tools">
      <Text className="pt-2 text-xs text-text-muted">For You (R10): how the feed answers</Text>
      <View className="flex-row flex-wrap gap-2 py-2">
        {FEED_MODES.map((m) => (
          <Button
            key={m.value}
            label={m.label}
            size="sm"
            variant={mode === m.value ? 'primary' : 'secondary'}
            onPress={() => {
              mockDiscovery!.feedMode = m.value;
              setMode(m.value);
              refresh();
            }}
            testID={`dev-feed-mode-${m.value}`}
          />
        ))}
      </View>
      <Toggle
        title="For You: slow feed (+1.5 s)"
        subtitle="To see the saved page first, then the fresh one"
        value={slow}
        onChange={(v) => {
          mockDiscovery!.feedLatencyMs = v ? 1500 : 0;
          setSlow(v);
        }}
        testID="dev-feed-slow"
      />
    </View>
  );
}

/** F10: mock speed, Home's server switches, release-module flags, catalogue churn. */
export function SearchDevTools() {
  const control = useMockControl();
  const refreshHome = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.discoverHome });
  return (
    <Card flush className="px-4" testID="dev-search-tools">
      <Text className="pt-3 text-sm font-display text-text">
        Search and discovery (F10) · catalogue: {config.mockCatalogueSize} products
      </Text>
      <Text className="pt-2 text-xs text-text-muted">
        Mock API speed (images load from the web)
      </Text>
      <View className="flex-row flex-wrap gap-2 py-2">
        {NETWORKS.map((n) => (
          <Button
            key={n.value}
            label={n.label}
            size="sm"
            variant={control.network === n.value ? 'primary' : 'secondary'}
            onPress={() => control.set({ network: n.value })}
            testID={`dev-network-${n.value}`}
          />
        ))}
      </View>
      <Toggle
        title="Home: send the featured section"
        subtitle="R10 featured items at the top of Home (the server decides)"
        value={control.homeFeatured}
        onChange={(v) => {
          control.set({ homeFeatured: v });
          refreshHome();
        }}
        testID="dev-home-featured"
      />
      <Toggle
        title="Home: send an unknown section type"
        subtitle="campaign_banner: this app version must skip it quietly"
        value={control.homeUnknownSection}
        onChange={(v) => {
          control.set({ homeUnknownSection: v });
          refreshHome();
        }}
        testID="dev-home-unknown"
      />
      <FlagToggle
        flag="forYouFeed"
        title="Flag: For You feed"
        subtitle="R10: the feed on Home, feedback and undo (off by default)"
      />
      <FlagToggle
        flag="leaderboards"
        title="Flag: Leaderboards"
        subtitle="R10: Discover entry, Leaderboards screen, seller opt-out (off by default)"
      />
      <FlagToggle
        flag="featuredCollections"
        title="Flag: Featured collections"
        subtitle="R10: Discover rail, Home section, collection pages (off by default)"
      />
      <FeedDevTools />
      <FlagToggle
        flag="studentMarketplace"
        title="Flag: Student marketplace"
        subtitle="R7: campuses, student badge, campus services and delivery (off by default)"
      />
      <FlagToggle
        flag="tips"
        title="Flag: Tips"
        subtitle="R1: Tip button, Top supporters, tip settings, tips in earnings (off by default)"
      />
      <FlagToggle
        flag="payWhatYouWant"
        title="Flag: Pay what you want"
        subtitle="R1: PWYW pricing in the editor and the amount picker (off by default)"
      />
      <FlagToggle
        flag="bundles"
        title="Flag: Bundles"
        subtitle="R1: bundle builder, bundle pages, library groups (off by default)"
      />
      <View className="pt-3">
        <Button
          label="List benchmark (500 products, scroll fps)"
          variant="secondary"
          onPress={() => router.push('/dev/list-benchmark')}
          testID="dev-open-list-benchmark"
        />
      </View>
      <View className="py-3">
        <Button
          label="Change the catalogue now (+20 new, 50 re-priced)"
          variant="secondary"
          onPress={async () => {
            await mockProducts?.devChurn({ add: 20, reprice: 50 });
            toast.show('Catalogue changed: keep scrolling, nothing repeats', 'success');
          }}
          testID="dev-catalogue-churn"
        />
      </View>
    </Card>
  );
}
