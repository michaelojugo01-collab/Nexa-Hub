import type { ProductTypeDef } from '@nexa/api-contract';
import { isApiError } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, ErrorState, IconButton, Screen, Skeleton, Text } from '@/components';
import { useFunnelStep } from '@/features/onboarding/use-funnel-step';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { useUpdateOnboarding } from '@/features/onboarding/use-onboarding';
import { useProductTypes } from '@/features/products/use-product-types';
import { BecomeSellerSheet } from '@/features/profile/BecomeSellerSheet';
import { isSeller } from '@/features/profile/is-seller';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';

import { launchCopy } from './copy';
import { useLaunch } from './launch-store';
import { ProductIdeasSheet } from './ProductIdeasSheet';
import { startFirstProduct } from './start-first-product';

const copy = launchCopy.pick;

/** Does the seller already have a store? (GET /v1/me/store; 404 = not yet.) */
async function hasStore() {
  try {
    const store = await api.getMyStore();
    queryClient.setQueryData(queryKeys.myStore, store);
    return true;
  } catch (error) {
    if (isApiError(error) && error.status === 404) return false;
    throw error;
  }
}

/**
 * Fast path, before step 1: "What will you sell first?" Friendly tiles from the product types
 * (data, never named in code) and the server's ideas. The answer presets the store category
 * and the first product; buyers accept the seller agreement (F13 sheet) on the way.
 */
export function LaunchStartScreen() {
  useFunnelStep('launch_pick');
  const types = useProductTypes();
  const seller = useAuthStore((s) => isSeller(s.user));
  // R2: sellers with a store can bring their listings instead (needs the store first).
  const imports = useFeatureFlag('imports');
  const choose = useLaunch((s) => s.choose);
  const saveAnswers = useUpdateOnboarding();
  const [ideas, setIdeas] = useState(false);
  const [agreement, setAgreement] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function carryOn() {
    setBusy(true);
    setNotice(null);
    try {
      const { typeCode, categorySlug } = useLaunch.getState();
      if (await hasStore()) await startFirstProduct(typeCode!, categorySlug);
      else router.push({ pathname: '/seller/setup', params: { launch: '1' } });
    } catch (error) {
      setNotice(
        isOfflineError(error)
          ? 'You’re offline. Try again when you’re connected.'
          : errorMessage(error),
      );
    } finally {
      setBusy(false);
    }
  }

  function pick(typeCode: string, categorySlug: string) {
    choose(typeCode, categorySlug);
    // Saved on the server too (a new phone picks up the same answer); not needed to go on.
    saveAnswers.mutate({ answers: { firstProductType: typeCode, category: categorySlug } });
    if (seller) void carryOn();
    else setAgreement(true);
  }

  const groups = [...new Set((types.data ?? []).map((t) => t.group))];

  return (
    <Screen testID="launch-start" edges={['top', 'bottom']} scroll>
      <View className="flex-row items-center gap-2 py-2">
        <IconButton
          icon="close"
          accessibilityLabel={launchCopy.finishLater}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          className="-ml-3"
          testID="launch-start-close"
        />
        <Text className="flex-1 font-display text-overline uppercase text-text-muted">
          {launchCopy.title}
        </Text>
      </View>
      <View className="gap-2 pb-4 pt-2">
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {copy.title}
        </Text>
        <Text className="text-body text-text-muted">{copy.subtitle}</Text>
        {imports && seller ? (
          <Button
            label={copy.moving}
            variant="ghost"
            size="sm"
            className="-ml-4 self-start"
            onPress={() => router.push('/seller/imports/new' as never)}
            testID="launch-import"
          />
        ) : null}
      </View>
      {notice ? <InlineNotice tone="error" message={notice} testID="launch-start-notice" /> : null}

      {types.isPending ? (
        <View className="gap-3" testID="launch-start-loading">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </View>
      ) : types.isError ? (
        <ErrorState
          variant={isOfflineError(types.error) ? 'offline' : 'error'}
          message={errorMessage(types.error)}
          onRetry={() => void types.refetch()}
          retrying={types.isFetching}
          testID="launch-start-error"
        />
      ) : (
        <View className="gap-2 pb-4">
          {groups.map((group) => (
            <View key={group} className="gap-2">
              <Text
                accessibilityRole="header"
                className="pt-4 font-display text-overline uppercase text-text-muted">
                {group}
              </Text>
              <View className="gap-2">
                {types
                  .data!.filter((t) => t.group === group)
                  .map((t) => (
                    <TypeTile
                      key={t.code}
                      type={t}
                      disabled={busy}
                      onPress={() => pick(t.code, t.defaultCategorySlug)}
                    />
                  ))}
              </View>
            </View>
          ))}
          <View className="items-start pt-4">
            <Button
              label={copy.ideas}
              variant="secondary"
              onPress={() => setIdeas(true)}
              testID="launch-ideas"
            />
          </View>
        </View>
      )}

      <ProductIdeasSheet
        visible={ideas}
        onClose={() => setIdeas(false)}
        onUse={(idea) => {
          setIdeas(false);
          pick(idea.typeCode, idea.categorySlug);
        }}
      />
      <BecomeSellerSheet
        visible={agreement}
        onClose={() => setAgreement(false)}
        onBecameSeller={() => void carryOn()}
      />
    </Screen>
  );
}

function TypeTile({
  type,
  disabled,
  onPress,
}: {
  type: ProductTypeDef;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${type.name}. ${type.description}`}
      testID={`launch-type-${type.code}`}
      className="min-h-12 w-full gap-1 rounded-lg border border-border bg-surface p-4 active:bg-surface-muted">
      <Text className="font-display text-subheading uppercase text-text">{type.name}</Text>
      <Text className="text-body-sm text-text-muted">{type.description}</Text>
    </Pressable>
  );
}
