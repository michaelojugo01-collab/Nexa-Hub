import Ionicons from '@expo/vector-icons/Ionicons';
import type { Campus, StudentMarketplaceSection } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  RefreshControl,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { openProduct, openSearch } from '@/features/discover/navigation';
import { ProductRail } from '@/features/discover/ProductRail';
import { SectionHeader } from '@/features/discover/SectionHeader';
import { TopBar } from '@/features/discover/TopBar';
import { InfoButton } from '@/features/guidance/InfoButton';
import { SearchBarButton } from '@/features/search/SearchBarButton';
import { CAMPUS_DELIVERY_LABELS } from '@/features/search/search-params';
import { track } from '@/lib/analytics';
import { useFeatureFlag } from '@/lib/flags';
import { useOnline } from '@/lib/use-online';
import { useTheme } from '@/theme/ThemeProvider';

import { CampusUnavailable } from './CampusUnavailable';
import { campusCopy } from './copy';
import { useStudentVerification } from './use-student-verification';
import { useMyCampus, useStudentMarketplace } from './use-campus';

const copy = campusCopy.marketplace;
const openPicker = () => router.push('/student-marketplace/campus');

/**
 * Student marketplace (R7): one campus at a time. Sections, their order and what is in them
 * are the server's (this campus, nearby, services, books, notes, thrift).
 */
export function StudentMarketplaceScreen() {
  const on = useFeatureFlag('studentMarketplace');
  return on ? <Marketplace /> : <CampusUnavailable />;
}

function MarketplaceSkeleton() {
  return (
    <View className="gap-6 px-5 pt-5" testID="student-market-loading" accessibilityLabel="Loading">
      {[0, 1].map((row) => (
        <View key={row} className="gap-3">
          <Skeleton className="h-5 w-40" />
          <View className="flex-row gap-3">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="aspect-square w-40 rounded-lg" />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function CampusSwitch({ campus }: { campus: Campus }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={openPicker}
      accessibilityRole="button"
      accessibilityLabel={copy.changeLabel(campus.name)}
      testID="student-market-campus"
      className="mx-5 min-h-12 flex-row items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 active:opacity-80">
      <Ionicons name="school-outline" size={22} color={colors.text} />
      <View className="flex-1">
        <Text className="font-display text-subheading text-text">{campus.shortName}</Text>
        <Text className="text-caption text-text-muted" numberOfLines={1}>
          {campus.name}
        </Text>
      </View>
      <Text className="font-display text-label uppercase text-text-muted">{copy.change}</Text>
    </Pressable>
  );
}

function Section({ section }: { section: StudentMarketplaceSection }) {
  return (
    <View testID={`student-section-${section.type}`}>
      <SectionHeader
        title={section.title}
        testID={`student-section-${section.type}-header`}
        onSeeAll={() => openSearch(section.browse)}
      />
      {section.subtitle ? (
        <Text className="-mt-1 px-5 pb-2 text-caption text-text-muted">{section.subtitle}</Text>
      ) : null}
      <ProductRail
        products={section.items}
        testID={`student-rail-${section.type}`}
        onPress={(product, position) => {
          track('result_tapped', {
            kind: `student:${section.type}`,
            position,
            id: product.id,
            query: '',
          });
          openProduct(product, 'discover');
        }}
      />
    </View>
  );
}

/** For signed-in people the server would let start a student check. */
function VerifyCard() {
  const check = useStudentVerification();
  if (!check.data?.can.startEmail) return null;
  return (
    <Card className="mx-5 mt-6 gap-3" testID="student-market-verify">
      <View className="gap-1">
        <Text accessibilityRole="header" className="font-display text-subheading text-text">
          {campusCopy.verify.cardTitle}
        </Text>
        <Text className="text-body-sm text-text-muted">{campusCopy.verify.cardBody}</Text>
      </View>
      <Button
        label={campusCopy.verify.cardAction}
        variant="secondary"
        onPress={() => router.push('/account/student-verification')}
        testID="student-market-verify-start"
      />
    </Card>
  );
}

function SafetyTips({ tips }: { tips: string[] }) {
  if (!tips.length) return null;
  return (
    <Card className="mx-5 mt-6" testID="student-market-safety">
      <View className="flex-row items-center">
        <Text accessibilityRole="header" className="flex-1 font-display text-subheading text-text">
          {copy.safety}
        </Text>
        <InfoButton
          explainer="campus_safety"
          className="-my-3 -mr-3"
          testID="student-market-safety-info"
        />
      </View>
      <View className="gap-1 pt-1">
        {tips.map((tip) => (
          <Text key={tip} className="text-body-sm text-text-muted">
            • {tip}
          </Text>
        ))}
      </View>
    </Card>
  );
}

function Marketplace() {
  const online = useOnline();
  const physicalOn = useFeatureFlag('physicalProducts');
  const mine = useMyCampus();
  const { campus } = mine;
  const market = useStudentMarketplace(campus?.id ?? null);
  const [pulling, setPulling] = useState(false);

  const failed = (query: {
    error: Error | null;
    isRefetching: boolean;
    refetch: () => unknown;
  }) => (
    <ErrorState
      variant={online ? 'error' : 'offline'}
      message={online ? query.error?.message : undefined}
      onRetry={() => void query.refetch()}
      retrying={query.isRefetching}
      testID={online ? 'student-market-error' : 'student-market-offline'}
    />
  );

  let body: React.ReactNode;
  if (!campus) {
    if (mine.waiting) body = mine.query.isError ? failed(mine.query) : <MarketplaceSkeleton />;
    else {
      body = (
        <EmptyState
          icon="school-outline"
          title={copy.chooseTitle}
          description={copy.chooseBody}
          actionLabel={copy.choose}
          onAction={openPicker}
          testID="student-market-choose"
        />
      );
    }
  } else {
    let sections: React.ReactNode;
    if (market.isPending) sections = <MarketplaceSkeleton />;
    else if (!market.data) sections = failed(market);
    else if (!market.data.sections.length) {
      sections = (
        <EmptyState
          icon="school-outline"
          title={copy.emptyTitle(campus.shortName)}
          description={copy.emptyBody}
          actionLabel={copy.choose}
          onAction={openPicker}
          testID="student-market-empty"
        />
      );
    } else {
      sections = (
        <>
          {market.data.sections.map((s) => (
            <Section key={s.id} section={s} />
          ))}
          <VerifyCard />
          <SafetyTips tips={market.data.safetyTips} />
        </>
      );
    }
    body = (
      <ScrollView
        contentContainerClassName="pb-8 pt-1"
        testID="student-market-scroll"
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={async () => {
              setPulling(true);
              await market.refetch();
              setPulling(false);
            }}
          />
        }>
        <View className="gap-3">
          <CampusSwitch campus={campus} />
          <SearchBarButton
            label={copy.search(campus.shortName)}
            filters={{ campus: campus.id }}
            testID="student-market-search"
          />
          {!online && market.data ? (
            <View className="mx-5 rounded-md bg-surface-muted px-3 py-2">
              <Text className="text-caption text-text-muted">
                You’re offline. Showing what we loaded earlier.
              </Text>
            </View>
          ) : null}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2 px-5 py-1">
            <Chip
              label={copy.verified}
              onPress={() => openSearch({ campus: campus.id, verifiedStudents: true })}
              testID="student-market-verified"
            />
            {physicalOn
              ? (['campus_pickup', 'hostel_delivery'] as const).map((kind) => (
                  <Chip
                    key={kind}
                    label={CAMPUS_DELIVERY_LABELS[kind]}
                    onPress={() => openSearch({ campus: campus.id, campusDelivery: kind })}
                    testID={`student-market-${kind}`}
                  />
                ))
              : null}
          </ScrollView>
        </View>
        {sections}
      </ScrollView>
    );
  }

  return (
    <Screen padded={false} testID="student-market">
      <TopBar title={copy.title} testID="student-market-bar" />
      <View className="flex-1">{body}</View>
    </Screen>
  );
}
