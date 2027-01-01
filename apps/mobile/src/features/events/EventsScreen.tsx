import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Button,
  Chip,
  EmptyState,
  IconButton,
  Input,
  Screen,
  ScreenHeader,
  Sheet,
  Text,
} from '@/components';
import { useMyCampus } from '@/features/campus/use-campus';
import { PagedList } from '@/features/common/query-ui';
import { SectionHeader } from '@/features/discover/SectionHeader';
import { useFeatureFlag } from '@/lib/flags';
import { formatKobo } from '@/lib/money';
import { useDebouncedValue } from '@/lib/use-debounced-value';

import { copy } from './copy';
import { EventRail, EventRow } from './event-ui';
import {
  useEventList,
  useEventOptions,
  useEventSections,
  useSignedIn,
  type EventFilters,
} from './use-events';

/** Amounts offered as filters, in kobo. The server does the filtering. */
const PRICES = [500_000, 1_000_000, 2_500_000];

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
  if (!options.length) return null;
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
  value: EventFilters;
  onApply: (filters: EventFilters) => void;
}) {
  const options = useEventOptions().data;
  // R7: the campus they browse; nothing while the student marketplace is off.
  const students = useFeatureFlag('studentMarketplace');
  const mine = useMyCampus().campus;
  const campus = students ? mine : null;
  const [draft, setDraft] = useState(value);
  const set = (patch: Partial<EventFilters>) => setDraft((d) => ({ ...d, ...patch }));
  const choices = (list: { key: string; label: string }[] | undefined) =>
    (list ?? []).map((c) => ({ value: c.key, label: c.label }));
  const price = draft.free ? 'free' : draft.maxPriceKobo;
  return (
    <View className="gap-5 pb-2">
      <Choice
        title={copy.filters.when}
        options={choices(options?.when)}
        value={draft.when}
        onChange={(when) => set({ when: when as EventFilters['when'] })}
        testID="event-filter-when"
      />
      <Choice
        title={copy.filters.place}
        options={[
          { value: 'in_person', label: copy.filters.inPerson },
          { value: 'online', label: copy.filters.online },
        ]}
        value={draft.kind}
        onChange={(kind) => set({ kind: kind as EventFilters['kind'] })}
        testID="event-filter-kind"
      />
      <Choice<string | number>
        title={copy.filters.price}
        options={[
          { value: 'free', label: copy.filters.free },
          ...PRICES.map((p) => ({ value: p, label: `${copy.filters.max} ${formatKobo(p)}` })),
        ]}
        value={price}
        onChange={(p) =>
          set({
            free: p === 'free' ? true : undefined,
            maxPriceKobo: typeof p === 'number' ? p : undefined,
          })
        }
        testID="event-filter-price"
      />
      <Choice
        title={copy.filters.category}
        options={choices(options?.categories)}
        value={draft.category}
        onChange={(category) => set({ category })}
        testID="event-filter-category"
      />
      {campus ? (
        <Choice
          title={copy.filters.campus}
          options={[{ value: campus.id, label: campus.shortName }]}
          value={draft.campus}
          onChange={(id) => set({ campus: id })}
          testID="event-filter-campus"
        />
      ) : null}
      <Choice
        title={copy.filters.state}
        options={choices(options?.states)}
        value={draft.state}
        onChange={(state) => set({ state })}
        testID="event-filter-state"
      />
      <View className="gap-2">
        <Button
          label={copy.filters.apply}
          fullWidth
          onPress={() => onApply(draft)}
          testID="event-filter-apply"
        />
        <Button
          label={copy.filters.clear}
          variant="ghost"
          fullWidth
          onPress={() => onApply({})}
          testID="event-filter-clear"
        />
      </View>
    </View>
  );
}

/**
 * /events (R15): the server's sections (near you, this weekend, online, free, your campus), or a
 * list for a search or filters. Guests can look. `?campus=` and `?store=` open it filtered.
 */
export function EventsScreen() {
  const start = useLocalSearchParams<{ campus?: string; store?: string }>();
  const signedIn = useSignedIn();
  const [filters, setFilters] = useState<EventFilters>(() => ({
    campus: start.campus,
    store: start.store,
  }));
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const q = useDebouncedValue(search.trim(), 300);
  const used = Object.values(filters).filter((v) => v !== undefined).length;
  const browsing = !used && !q;
  const list = useEventList({ ...filters, q: q || undefined });
  const sections = useEventSections(undefined, browsing).data?.sections ?? [];

  return (
    <Screen padded={false} edges={['top']} testID="events-screen">
      <ScreenHeader
        title={copy.title}
        testID="events-header"
        right={
          signedIn ? (
            <IconButton
              icon="ticket-outline"
              accessibilityLabel={copy.tickets.title}
              onPress={() => router.push('/tickets')}
              className="-mr-3"
              testID="events-my-tickets"
            />
          ) : undefined
        }
      />
      <PagedList
        query={list}
        testID="events"
        header={
          <View className="pb-3">
            <View className="gap-3 px-5 pt-3">
              <Input
                label={copy.list.search}
                value={search}
                onChangeText={setSearch}
                placeholder={copy.list.searchPlaceholder}
                returnKeyType="search"
                autoCorrect={false}
                clearable
                testID="events-search"
              />
              <View className="flex-row gap-2">
                <Chip
                  label={used ? copy.list.filtersOn(used) : copy.list.filters}
                  selected={used > 0}
                  onPress={() => setOpen(true)}
                  testID="events-filters"
                />
                {used ? (
                  <Chip
                    label={copy.list.clear}
                    onPress={() => setFilters({})}
                    testID="events-clear"
                  />
                ) : null}
              </View>
            </View>
            {browsing
              ? sections.map((s) => (
                  <View key={s.key}>
                    <SectionHeader
                      title={s.title}
                      onSeeAll={() => setFilters(s.filters as EventFilters)}
                      testID={`events-section-${s.key}`}
                    />
                    <EventRail events={s.items} testID={`events-rail-${s.key}`} />
                  </View>
                ))
              : null}
            {browsing && sections.length ? <SectionHeader title={copy.list.all} /> : null}
          </View>
        }
        empty={
          browsing ? (
            <EmptyState
              icon="calendar-outline"
              title={copy.list.emptyTitle}
              description={copy.list.emptyBody}
              testID="events-empty"
            />
          ) : (
            <EmptyState
              icon="search-outline"
              title={copy.list.noneTitle}
              description={copy.list.noneBody}
              actionLabel={copy.list.clear}
              onAction={() => {
                setFilters({});
                setSearch('');
              }}
              testID="events-none"
            />
          )
        }
        renderItem={(e) => <EventRow event={e} />}
      />
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={copy.filters.title}
        snapPoints={[0.85]}
        testID="event-filter-sheet">
        {open ? (
          <ScrollView showsVerticalScrollIndicator={false}>
            <FilterForm
              value={filters}
              onApply={(next) => {
                setFilters(next);
                setOpen(false);
              }}
            />
          </ScrollView>
        ) : null}
      </Sheet>
    </Screen>
  );
}
