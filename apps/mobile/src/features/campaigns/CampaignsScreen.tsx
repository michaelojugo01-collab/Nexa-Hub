import type { CampaignSummary } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ListItem,
  Screen,
  Sheet,
  Text,
  Toggle,
} from '@/components';
import { useMyCampus } from '@/features/campus/use-campus';
import { shortDate } from '@/features/earnings/earnings-ui';
import { InfoButton } from '@/features/guidance/InfoButton';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useFeatureFlag } from '@/lib/flags';
import { formatKobo } from '@/lib/money';

import { Bar, ownerLine, PagedList, Platforms } from './campaign-ui';
import { copy } from './copy';
import {
  useCampaignOptions,
  useCampaigns,
  useSignedIn,
  type CampaignFilters,
} from './use-campaigns';

function CampaignCard({ campaign: c }: { campaign: CampaignSummary }) {
  const testID = `campaign-${c.id}`;
  return (
    <Card
      onPress={() => router.push({ pathname: '/campaigns/[id]', params: { id: c.id } })}
      accessibilityLabel={`${c.title}, ${ownerLine(c)}, ${c.pay.label}, ${c.budgetLeft.label}`}
      className="mx-5 mb-3 gap-3"
      testID={testID}>
      <View className="flex-row items-center gap-3">
        <Avatar name={c.owner.name} uri={c.owner.avatarUrl} size="sm" />
        <Text className="flex-1 text-body-sm text-text-muted" numberOfLines={1}>
          {ownerLine(c)}
        </Text>
        {c.joined ? (
          <Badge label={copy.list.joined} variant="success" testID={`${testID}-joined`} />
        ) : !c.eligible ? (
          <Badge
            label={copy.list.notEligible}
            icon="lock-closed"
            testID={`${testID}-not-eligible`}
          />
        ) : null}
      </View>
      <View className="gap-1">
        <Text variant="subheading" className="text-text" numberOfLines={2}>
          {c.title}
        </Text>
        <Text variant="label" className="text-text" testID={`${testID}-pay`}>
          {c.pay.label}
        </Text>
      </View>
      <Bar
        percent={c.budgetLeft.remainingPercent}
        label={c.budgetLeft.label}
        testID={`${testID}-budget`}
      />
      <View className="flex-row items-center justify-between">
        <Platforms platforms={c.platforms} />
        <Text className="text-caption text-text-muted">{copy.list.ends(shortDate(c.endsAt))}</Text>
      </View>
    </Card>
  );
}

/** Amounts offered as filters, in kobo. The server does the filtering. */
const RATES = [50_000, 100_000, 500_000];
const BUDGETS = [5_000_000, 10_000_000, 20_000_000];

function Choice<T extends string | number>({
  title,
  options,
  value,
  onChange,
  testID,
}: {
  title: string;
  options: { value: T; label: string }[];
  value: T | undefined;
  onChange: (value: T | undefined) => void;
  testID: string;
}) {
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" variant="label" className="text-text">
        {title}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <Chip
          label={copy.filters.any}
          selected={value === undefined}
          onPress={() => onChange(undefined)}
          accessibilityLabel={`${title}, ${copy.filters.any}`}
          testID={`${testID}-any`}
        />
        {options.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            selected={value === o.value}
            onPress={() => onChange(o.value)}
            testID={`${testID}-${o.value}`}
          />
        ))}
      </View>
    </View>
  );
}

function FilterForm({
  value,
  onApply,
}: {
  value: CampaignFilters;
  onApply: (filters: CampaignFilters) => void;
}) {
  const options = useCampaignOptions().data;
  // R7: the campus they browse; null while the student marketplace is off.
  const students = useFeatureFlag('studentMarketplace');
  const mine = useMyCampus().campus;
  const campus = students ? mine : null;
  const [draft, setDraft] = useState(value);
  const set = (patch: Partial<CampaignFilters>) => setDraft((d) => ({ ...d, ...patch }));
  const naira = (kobo: number) => ({ value: kobo, label: formatKobo(kobo) });
  return (
    <View className="gap-5 pb-2">
      <Choice
        title={copy.filters.type}
        options={(options?.types ?? []).map((t) => ({ value: t.type, label: t.label }))}
        value={draft.type}
        onChange={(type) => set({ type })}
        testID="campaign-filter-type"
      />
      <Choice
        title={copy.filters.platform}
        options={(options?.platforms ?? []).map((p) => ({ value: p.platform, label: p.label }))}
        value={draft.platform}
        onChange={(platform) => set({ platform })}
        testID="campaign-filter-platform"
      />
      <Choice
        title={copy.filters.rate}
        options={RATES.map(naira)}
        value={draft.minRateKobo}
        onChange={(minRateKobo) => set({ minRateKobo })}
        testID="campaign-filter-rate"
      />
      <Choice
        title={copy.filters.budget}
        options={BUDGETS.map(naira)}
        value={draft.minBudgetLeftKobo}
        onChange={(minBudgetLeftKobo) => set({ minBudgetLeftKobo })}
        testID="campaign-filter-budget"
      />
      <Choice
        title={copy.filters.category}
        options={(options?.categories ?? []).map((c) => ({ value: c.slug, label: c.name }))}
        value={draft.category}
        onChange={(category) => set({ category })}
        testID="campaign-filter-category"
      />
      {campus ? (
        <Choice
          title={copy.filters.campus}
          options={[{ value: campus.id, label: campus.shortName }]}
          value={draft.campus}
          onChange={(id) => set({ campus: id })}
          testID="campaign-filter-campus"
        />
      ) : null}
      <View className="min-h-12 flex-row items-center justify-between gap-3">
        <Text className="flex-1 text-body text-text">{copy.filters.eligible}</Text>
        <Toggle
          value={draft.eligible === true}
          onValueChange={(on) => set({ eligible: on || undefined })}
          accessibilityLabel={copy.filters.eligible}
          testID="campaign-filter-eligible"
        />
      </View>
      <View className="gap-2">
        <Button
          label={copy.filters.apply}
          fullWidth
          onPress={() => onApply(draft)}
          testID="campaign-filter-apply"
        />
        <Button
          label={copy.filters.clear}
          variant="ghost"
          fullWidth
          onPress={() => onApply({})}
          testID="campaign-filter-clear"
        />
      </View>
    </View>
  );
}

/** /campaigns (R14): what's live, for people who post. Guests can look. */
export function CampaignsScreen() {
  const on = useFeatureFlag('campaigns');
  const signedIn = useSignedIn();
  const [filters, setFilters] = useState<CampaignFilters>({});
  const [open, setOpen] = useState(false);
  const list = useCampaigns(filters);
  // The server says who may set up a brand (never someone who already has a store).
  const brand = !!useCampaignOptions().data?.canApplyAsBrand;
  const used = Object.values(filters).filter((v) => v !== undefined).length;

  return (
    <Screen padded={false} edges={['top']} testID="campaigns-screen">
      <ItemHeader
        title={copy.title}
        testID="campaigns-header"
        right={
          on ? (
            <InfoButton explainer="campaign_payments" className="-mr-3" testID="campaigns-info" />
          ) : undefined
        }
      />
      {!on ? (
        <EmptyState icon="megaphone-outline" title={copy.off} testID="campaigns-off" />
      ) : (
        <PagedList
          query={list}
          testID="campaigns"
          header={
            <View className="gap-4 px-5 py-4">
              <Text className="text-body text-text-muted">{copy.body}</Text>
              {signedIn ? (
                <Card flush className="px-4">
                  <ListItem
                    icon="film-outline"
                    title={copy.list.posts}
                    subtitle={copy.list.postsBody}
                    onPress={() => router.push('/campaigns/posts')}
                    testID="campaigns-my-posts"
                  />
                  <ListItem
                    icon="at-outline"
                    title={copy.list.accounts}
                    subtitle={copy.list.accountsBody}
                    onPress={() => router.push('/campaigns/accounts')}
                    testID="campaigns-my-accounts"
                    last={!brand}
                  />
                  {brand ? (
                    <ListItem
                      icon="business-outline"
                      title={copy.list.brand}
                      subtitle={copy.list.brandBody}
                      onPress={() => router.push('/campaigns/brand')}
                      testID="campaigns-brand"
                      last
                    />
                  ) : null}
                </Card>
              ) : null}
              <Chip
                label={used ? copy.list.filtersOn(used) : copy.list.filters}
                selected={used > 0}
                onPress={() => setOpen(true)}
                className="self-start"
                testID="campaigns-filters"
              />
            </View>
          }
          empty={
            <EmptyState
              icon="megaphone-outline"
              title={used ? copy.list.noneTitle : copy.list.emptyTitle}
              description={used ? copy.list.noneBody : copy.list.emptyBody}
              actionLabel={used ? copy.list.clear : undefined}
              onAction={used ? () => setFilters({}) : undefined}
              testID="campaigns-empty"
            />
          }
          renderItem={(c) => <CampaignCard campaign={c} />}
        />
      )}
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={copy.filters.title}
        testID="campaign-filters">
        {open ? (
          <FilterForm
            value={filters}
            onApply={(next) => {
              setFilters(next);
              setOpen(false);
            }}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}
