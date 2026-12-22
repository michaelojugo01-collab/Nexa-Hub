import type { BrandAccount, BrandApplication } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, EmptyState, Input, Screen, Text } from '@/components';
import { GuestGate } from '@/features/guest/GuestGate';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';

import { Fact, Loaded, Notice } from './campaign-ui';
import { ownerCopy } from './owner-copy';
import { useSignedIn } from './use-campaigns';
import { useApplyBrand, useBrand } from './use-my-campaigns';

const words = ownerCopy.brand;
const BADGE = {
  none: { variant: 'neutral', icon: 'business' },
  pending: { variant: 'warning' },
  approved: { variant: 'success' },
  rejected: { variant: 'error' },
} as const;

function Form({ brand: b }: { brand: BrandAccount }) {
  const apply = useApplyBrand();
  const [form, setForm] = useState({
    name: b.name,
    website: b.website ?? '',
    about: b.about,
    contactName: b.contactName,
    contactRole: b.contactRole,
    cacNumber: b.cacNumber ?? '',
  });
  const field = (key: keyof typeof form) => ({
    label: words.fields[key],
    value: form[key],
    onChangeText: (text: string) => setForm((f) => ({ ...f, [key]: text })),
    testID: `brand-${key}`,
  });
  const ready = !!(form.name && form.about && form.contactName && form.contactRole);
  const send = () => {
    const body: BrandApplication = {
      ...form,
      website: form.website.trim() || null,
      cacNumber: form.cacNumber.trim() || null,
    };
    apply.mutate(body, { onSuccess: () => toast.show(words.sent, 'success') });
  };
  return (
    <View className="gap-5">
      <Input {...field('name')} maxLength={80} />
      <Input {...field('about')} helper={words.aboutHelper} multiline maxLength={300} />
      <Input {...field('website')} kind="url" />
      <Input {...field('contactName')} kind="name" maxLength={80} />
      <Input {...field('contactRole')} helper={words.roleHelper} maxLength={60} />
      <Input
        {...field('cacNumber')}
        helper={words.cacHelper}
        autoCapitalize="characters"
        maxLength={20}
      />
      {apply.isError ? (
        <Notice icon="alert-circle-outline" body={errorMessage(apply.error)} testID="brand-error" />
      ) : null}
      <Button
        label={words.send}
        fullWidth
        disabled={!ready}
        loading={apply.isPending}
        onPress={send}
        testID="brand-send"
      />
    </View>
  );
}

function Details({ brand: b }: { brand: BrandAccount }) {
  const applying = b.can.apply;
  return (
    <View className="gap-6 py-5">
      <View className="items-start gap-2">
        {b.state !== 'none' ? (
          <Badge label={b.stateLabel} {...BADGE[b.state]} testID="brand-state" />
        ) : null}
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {b.name || words.title}
        </Text>
        <Text className="text-body text-text-muted" testID="brand-state-line">
          {b.stateLine}
        </Text>
      </View>
      {b.note ? (
        <Notice
          icon="chatbox-ellipses-outline"
          title={ownerCopy.detail.note}
          body={b.note}
          testID="brand-note"
        />
      ) : null}
      {b.can.verifyIdentity ? (
        <Button
          label={words.verify}
          fullWidth
          onPress={() => router.push('/seller/verification')}
          testID="brand-verify"
        />
      ) : null}
      {b.can.createCampaigns ? (
        <Button
          label={words.campaigns}
          variant={b.can.verifyIdentity ? 'secondary' : 'primary'}
          fullWidth
          onPress={() => router.push('/seller/campaigns')}
          testID="brand-campaigns"
        />
      ) : null}
      {applying ? (
        <Form brand={b} />
      ) : b.state !== 'none' ? (
        <Card className="gap-3">
          <Text className="text-body text-text">{b.about}</Text>
          {b.website ? <Fact label={words.website} value={b.website} /> : null}
          <Fact label={words.contact} value={`${b.contactName}, ${b.contactRole}`} />
          {b.cacNumber ? <Fact label={words.cac} value={b.cacNumber} /> : null}
        </Card>
      ) : null}
    </View>
  );
}

/** /campaigns/brand (R14, D15): a company without a store asks to run campaigns. */
export function BrandScreen() {
  const on = useFeatureFlag('campaigns');
  const signedIn = useSignedIn();
  const brand = useBrand();
  if (on && !signedIn) {
    return <GuestGate reason="campaign" returnTo="/campaigns/brand" testID="guest-brand" />;
  }
  return (
    <Screen scroll padded={false} edges={['top', 'bottom']} testID="brand-screen">
      <ItemHeader title={words.header} testID="brand-header" />
      <View className="px-5">
        {on ? (
          <Loaded query={brand} testID="brand">
            {/* A new answer (sent, rejected) starts the form again from what the server has. */}
            {(data) => <Details key={data.state} brand={data} />}
          </Loaded>
        ) : (
          <EmptyState icon="megaphone-outline" title={ownerCopy.off} testID="brand-off" />
        )}
      </View>
    </Screen>
  );
}
