import { zodResolver } from '@hookform/resolvers/zod';
import type { OwnStore } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import {
  router,
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
  type Href,
} from 'expo-router';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Alert, Platform, View } from 'react-native';

import { Button, Card, IconButton, Input, Screen, Text } from '@/components';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { storeFormSchema, type StoreForm } from '@/lib/schemas';
import { normalizeSlugInput, suggestSlug } from '@/lib/slug';
import { storeLinkLabel } from '@/lib/store-links';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { launchCopy } from '@/features/launch/copy';
import { LaunchHeader } from '@/features/launch/LaunchHeader';
import { useLaunch } from '@/features/launch/launch-store';
import { startFirstProduct } from '@/features/launch/start-first-product';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

import { BioField, CategoryPicker, SlugField } from './StoreFormFields';
import { applyOwnStore } from './use-my-store';
import { slugBlocksNext, useSlugAvailability } from './use-slug-availability';

const SLUG_ERRORS = ['SLUG_TAKEN', 'SLUG_RESERVED', 'SLUG_INVALID'];

/**
 * Store setup on one screen (onboarding D2): name (prefilled from the seller's name), link
 * (suggested from the name), category (prefilled from "What will you sell first?") and an
 * optional bio. Photos are added later in Edit store. In the fast path (`?launch=1`) it is
 * step 1 of 3 and carries on to the first product.
 */
export function StoreSetupScreen() {
  const { launch } = useLocalSearchParams<{ launch?: string }>();
  const inLaunch = launch === '1';
  const navigation = useNavigation();
  const displayName = useAuthStore((s) => s.user?.displayName ?? '');
  const launchCategory = useLaunch((s) => s.categorySlug);
  const [slugEdited, setSlugEdited] = useState(false);
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Where to go once the leave-guard is off (set on success; see the effect below).
  const [exitTo, setExitTo] = useState<Href | null>(null);

  const { control, setValue, setError, handleSubmit, getValues, formState } = useForm<StoreForm>({
    resolver: zodResolver(storeFormSchema),
    defaultValues: {
      name: displayName,
      slug: suggestSlug(displayName),
      categorySlug: launchCategory ?? '',
      bio: '',
    },
    mode: 'onChange',
  });
  const slug = useWatch({ control, name: 'slug' });
  const slugStatus = useSlugAvailability(slug);

  const publish = useMutation({
    mutationFn: (values: StoreForm) =>
      api.createStore({
        name: values.name.trim(),
        slug: values.slug,
        categorySlug: values.categorySlug,
        bio: values.bio.trim() || null,
        avatarUploadId: null,
        bannerUploadId: null,
        visibility: 'public',
      }),
    onSuccess: async (store: OwnStore) => {
      await applyOwnStore(store);
      if (!inLaunch) {
        setExitTo('/seller/published');
        return;
      }
      const { typeCode, categorySlug } = useLaunch.getState();
      if (!typeCode) {
        setExitTo('/seller/launch');
        return;
      }
      try {
        await startFirstProduct(typeCode, categorySlug ?? store.category?.slug ?? null);
      } catch (error) {
        // The store is saved; the product can be started from the checklist.
        setNotice(errorMessage(error));
        setExitTo('/store');
      }
    },
    onError: (error) => {
      const code = errorCode(error);
      if (code && SLUG_ERRORS.includes(code)) {
        // Someone took the link since the live check: show the reason on the link field.
        queryClient.removeQueries({ queryKey: queryKeys.slugAvailability(getValues('slug')) });
        setError('slug', { type: 'server', message: errorMessage(error) });
        return;
      }
      if (code === 'STORE_EXISTS') {
        toast.show(errorMessage(error), 'info');
        setExitTo('/store');
        return;
      }
      setNotice(
        isOfflineError(error)
          ? 'You’re offline. Your details are kept; try again when you’re connected.'
          : errorMessage(error),
      );
    },
  });

  usePreventRemove(
    Platform.OS !== 'web' && !inLaunch && touched && !exitTo && !publish.isPending,
    ({ data }) => {
      Alert.alert('Leave store setup?', 'What you’ve entered so far will be lost.', [
        { text: 'Keep going', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
      ]);
    },
  );

  useEffect(() => {
    if (exitTo) router.replace(exitTo);
  }, [exitTo]);

  const slugServerError = formState.errors.slug?.type === 'server';
  const submit = handleSubmit((values) => {
    setNotice(null);
    if (slugBlocksNext(slugStatus)) return;
    publish.mutate(values);
  });

  return (
    <Screen
      testID="store-setup"
      edges={['top', 'bottom']}
      scroll
      footer={
        <Button
          label={inLaunch ? launchCopy.store.continue : 'Publish store'}
          onPress={() => void submit()}
          loading={publish.isPending}
          disabled={slugBlocksNext(slugStatus) || slugServerError}
          fullWidth
          testID="setup-publish"
        />
      }>
      {inLaunch ? (
        <LaunchHeader step={1} />
      ) : (
        <View className="flex-row items-center py-2">
          <IconButton
            icon="close"
            onPress={() => router.back()}
            accessibilityLabel="Close store setup"
            className="-ml-3"
            testID="setup-back"
          />
        </View>
      )}
      <View className="gap-5 pb-8 pt-2" testID="setup-form">
        <View className="gap-1">
          <Text accessibilityRole="header" className="font-display text-title text-text">
            {inLaunch ? launchCopy.store.title : 'Set up your store'}
          </Text>
          <Text className="text-body text-text-muted">{launchCopy.store.subtitle}</Text>
        </View>
        <Controller
          control={control}
          name="name"
          render={({ field }) => (
            <Input
              label="Store name"
              placeholder="e.g. Bisi Bakes"
              autoCapitalize="words"
              value={field.value}
              onChangeText={(text) => {
                setTouched(true);
                field.onChange(text);
                if (!slugEdited) setValue('slug', suggestSlug(text), { shouldValidate: true });
              }}
              onBlur={field.onBlur}
              error={formState.errors.name?.message}
              testID="setup-name"
            />
          )}
        />
        <Controller
          control={control}
          name="slug"
          render={({ field }) => (
            <SlugField
              value={field.value}
              onChange={(text) => {
                setTouched(true);
                setSlugEdited(true);
                field.onChange(normalizeSlugInput(text));
              }}
              onBlur={field.onBlur}
              status={slugStatus}
              error={slugServerError ? formState.errors.slug?.message : undefined}
              testID="setup-slug"
            />
          )}
        />
        {slug ? (
          <Card className="gap-1 bg-surface-muted" testID="setup-link-preview">
            <Text className="text-xs text-text-muted">Your link</Text>
            <Text className="text-base font-display text-text">{storeLinkLabel(slug)}</Text>
          </Card>
        ) : null}
        <Controller
          control={control}
          name="categorySlug"
          render={({ field }) => (
            <CategoryPicker
              value={field.value}
              onChange={(value) => {
                setTouched(true);
                field.onChange(value);
              }}
              error={formState.errors.categorySlug?.message}
              testID="setup-category"
            />
          )}
        />
        <Controller
          control={control}
          name="bio"
          render={({ field }) => (
            <BioField
              value={field.value}
              onChange={(text) => {
                setTouched(true);
                field.onChange(text);
              }}
              onBlur={field.onBlur}
              error={formState.errors.bio?.message}
              testID="setup-bio"
            />
          )}
        />
        {notice ? <InlineNotice tone="error" message={notice} testID="setup-notice" /> : null}
      </View>
    </Screen>
  );
}
