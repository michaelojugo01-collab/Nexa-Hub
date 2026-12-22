import type { ProductTypeDef } from '@nexa/api-contract';
import { layout, spacing } from '@nexa/ui';
import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, SectionList, View } from 'react-native';

import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  Screen,
  Skeleton,
  StepProgress,
  Text,
} from '@/components';
import { api } from '@/lib/api/client';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { InlineNotice } from '@/features/auth/InlineNotice';

import { campusCopy } from '@/features/campus/copy';
import { VerifyCard } from '@/features/campus/VerifyCard';

import { modeWords } from './product-ui';
import { applyOwnProduct } from './use-own-product';
import { useProductTypes } from './use-product-types';

/** Create product, step 1 of 5: pick a type (grouped and searchable, all from the API). */
export function TypePickerScreen() {
  const types = useProductTypes();
  // `?q=service` opens the list on one kind of thing (R9 "Offer a service").
  const { q: preset } = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(preset ?? '');
  const create = useMutation({
    mutationFn: (type: ProductTypeDef) => api.createProduct({ typeCode: type.code }),
    onSuccess: (product) => {
      applyOwnProduct(product);
      router.replace({ pathname: '/seller/products/[id]', params: { id: product.id } });
    },
  });

  const q = query.trim().toLowerCase();
  const matches = (types.data ?? []).filter(
    (t) => !q || `${t.name} ${t.description} ${t.group}`.toLowerCase().includes(q),
  );
  const sections = [...new Set(matches.map((t) => t.group))].map((group) => ({
    title: group,
    data: matches.filter((t) => t.group === group),
  }));

  return (
    <Screen testID="type-picker" edges={[]} padded={false}>
      <View className="gap-3 px-5 pb-2 pt-3">
        <StepProgress step={1} total={5} label="Type" />
        <Text accessibilityRole="header" className="pt-2 text-title font-display text-text">
          What are you selling?
        </Text>
        <Input
          label="Search"
          placeholder="e.g. ebook, beats, Notion"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          testID="type-search"
        />
        {create.isError ? (
          <InlineNotice
            tone="error"
            message={
              isOfflineError(create.error)
                ? 'You’re offline. Connect to start a product; after that, your work is saved on this phone too.'
                : errorMessage(create.error)
            }
            testID="type-create-error">
            {errorCode(create.error) === 'NOT_A_STUDENT' ? (
              <Button
                label={campusCopy.verify.cardAction}
                size="sm"
                variant="secondary"
                onPress={() => router.push('/account/student-verification')}
                testID="type-verify-student"
              />
            ) : null}
          </InlineNotice>
        ) : null}
      </View>

      {types.isPending ? (
        <View className="gap-3 px-5" testID="type-loading">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-lg" />
          ))}
        </View>
      ) : types.isError ? (
        <ErrorState
          className="flex-1"
          variant={isOfflineError(types.error) ? 'offline' : 'error'}
          message={errorMessage(types.error)}
          onRetry={() => void types.refetch()}
          retrying={types.isFetching}
          testID="type-error"
        />
      ) : sections.length === 0 ? (
        <EmptyState
          className="flex-1"
          icon="search-outline"
          title="No types match"
          description="Try another word, or pick from the full list."
          actionLabel="Clear search"
          onAction={() => setQuery('')}
          testID="type-empty"
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(t) => t.code}
          contentContainerStyle={{
            paddingHorizontal: layout.screenPadding,
            paddingBottom: spacing[8],
          }}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            q ? undefined : (
              <VerifyCard
                className="mt-3"
                body={campusCopy.verify.listingBody}
                testID="type-verify-card"
              />
            )
          }
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <Text
              accessibilityRole="header"
              className="pb-2 pt-6 font-display text-overline uppercase text-text-muted">
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => create.mutate(item)}
              disabled={create.isPending}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}. ${item.description}`}
              accessibilityState={{
                busy: create.isPending && create.variables?.code === item.code,
              }}
              testID={`type-${item.code}`}
              className="mb-2 gap-1 rounded-lg border border-border bg-surface p-4 active:bg-surface-muted">
              <Text className="font-display text-subheading uppercase text-text">{item.name}</Text>
              <Text className="text-body-sm text-text-muted">{item.description}</Text>
              {item.kind === 'service' ? null : (
                <Text className="text-caption text-text-muted" testID={`type-${item.code}-mode`}>
                  Delivery: {item.modes.map((m) => modeWords[m].short).join(' or ')}
                </Text>
              )}
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}
