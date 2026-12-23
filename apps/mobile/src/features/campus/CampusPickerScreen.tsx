import Ionicons from '@expo/vector-icons/Ionicons';
import type { Campus, CampusType } from '@nexa/api-contract';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Input,
  ListItem,
  Screen,
  Skeleton,
  Text,
} from '@/components';
import { TopBar } from '@/features/discover/TopBar';
import { usePagedList } from '@/features/discover/use-paged-products';
import { errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { useOnline } from '@/lib/use-online';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { CampusUnavailable } from './CampusUnavailable';
import { campusCopy } from './copy';
import { useCampuses, useChooseCampus, useMyCampus } from './use-campus';

const copy = campusCopy.picker;
const TYPES: CampusType[] = ['university', 'polytechnic', 'college_of_education'];

type Row =
  { kind: 'heading'; key: string; title: string } | { kind: 'campus'; key: string; campus: Campus };

const section = (id: string, title: string, campuses: Campus[]): Row[] =>
  campuses.length
    ? [
        { kind: 'heading', key: `h-${id}`, title },
        ...campuses.map((campus): Row => ({ kind: 'campus', key: `${id}-${campus.id}`, campus })),
      ]
    : [];

/**
 * Pick the campus to browse. Recent and nearby (the server's lists, no location permission)
 * first, then every campus; search is the server's. Browsing a campus isn't verification.
 */
export function CampusPickerScreen() {
  const on = useFeatureFlag('studentMarketplace');
  return on ? <Picker /> : <CampusUnavailable />;
}

function Picker() {
  const mine = useMyCampus();
  const choose = useChooseCampus();
  const pick = (campus: Campus) =>
    choose.mutate(campus, {
      onSuccess: () =>
        router.canGoBack() ? router.back() : router.replace('/student-marketplace'),
      onError: (e) => toast.show(errorMessage(e), 'error'),
    });
  return (
    <Screen padded={false} testID="campus-picker">
      <TopBar title={copy.title} testID="campus-picker-bar" />
      <CampusList
        note={copy.note}
        selectedId={mine.campus?.id ?? null}
        busy={choose.isPending}
        onPick={pick}
      />
    </Screen>
  );
}

/** Search, type chips, recent, nearby and every campus. Also the student ID form's first step. */
export function CampusList({
  note,
  selectedId,
  busy = false,
  onPick,
}: {
  note: string;
  selectedId: string | null;
  busy?: boolean;
  onPick: (campus: Campus) => void;
}) {
  const { colors } = useTheme();
  const online = useOnline();
  const [text, setText] = useState('');
  const [type, setType] = useState<CampusType | null>(null);
  const q = useDebouncedValue(text, 300).trim();
  const list = useCampuses(q, type);
  const paged = usePagedList(list);
  const mine = useMyCampus();
  const browsing = !q && !type;

  const rows = useMemo<Row[]>(
    () => [
      ...(browsing ? section('recent', copy.recent, mine.recent) : []),
      ...(browsing ? section('nearby', copy.nearby, mine.nearby) : []),
      ...section('all', browsing ? copy.all : copy.results, paged.items),
    ],
    [browsing, mine.recent, mine.nearby, paged.items],
  );

  let body: React.ReactNode;
  if (list.isPending) {
    body = (
      <View className="gap-4 px-5 pt-4" testID="campus-picker-loading" accessibilityLabel="Loading">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-12 w-full rounded-md" />
        ))}
      </View>
    );
  } else if (!list.data) {
    body = (
      <ErrorState
        error={list.error}
        variant={online ? undefined : 'offline'}
        message={online ? list.error?.message : undefined}
        onRetry={() => void list.refetch()}
        retrying={list.isRefetching}
        testID={online ? 'campus-picker-error' : 'campus-picker-offline'}
      />
    );
  } else {
    body = (
      <FlashList<Row>
        testID="campus-picker-list"
        data={rows}
        keyExtractor={(r) => r.key}
        getItemType={(r) => r.kind}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: spacing[5], paddingBottom: spacing[8] }}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (paged.hasNextPage && !paged.fetchingNextPage && !paged.nextPageError)
            paged.fetchNextPage();
        }}
        ListEmptyComponent={
          <EmptyState
            icon="search-outline"
            title={copy.noneTitle}
            description={copy.noneBody}
            testID="campus-picker-empty"
          />
        }
        ListFooterComponent={
          paged.nextPageError ? (
            <Button
              label="Couldn’t load more. Retry"
              variant="secondary"
              size="sm"
              onPress={paged.fetchNextPage}
              className="mt-4 self-center"
              testID="campus-picker-retry-more"
            />
          ) : paged.fetchingNextPage ? (
            <ActivityIndicator color={colors.textMuted} accessibilityLabel="Loading more" />
          ) : null
        }
        renderItem={({ item }) =>
          item.kind === 'heading' ? (
            <Text
              accessibilityRole="header"
              className="pb-1 pt-5 font-display text-subheading text-text">
              {item.title}
            </Text>
          ) : (
            <ListItem
              icon="school-outline"
              title={item.campus.shortName}
              subtitle={`${item.campus.name} · ${item.campus.city}`}
              right={
                item.campus.id === selectedId ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={22}
                    color={colors.text}
                    accessibilityLabel="Selected"
                  />
                ) : undefined
              }
              disabled={busy}
              onPress={() => onPick(item.campus)}
              testID={`campus-${item.key}`}
            />
          )
        }
      />
    );
  }

  return (
    <View className="flex-1">
      <View className="gap-3 px-5 pb-3 pt-1">
        <Text className="text-body-sm text-text-muted">{note}</Text>
        <Input
          label="Campus"
          value={text}
          onChangeText={setText}
          placeholder={copy.search}
          autoCorrect={false}
          autoCapitalize="none"
          maxLength={60}
          clearable
          testID="campus-search"
        />
      </View>
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-2 px-5 py-1">
          {TYPES.map((t) => (
            <Chip
              key={t}
              label={campusCopy.types[t]}
              selected={type === t}
              onPress={() => setType(type === t ? null : t)}
              testID={`campus-type-${t}`}
            />
          ))}
        </ScrollView>
      </View>
      <View className="flex-1">{body}</View>
    </View>
  );
}
