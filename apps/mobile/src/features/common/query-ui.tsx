import type { LegalDocumentSummary } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { spacing } from '@nexa/ui';
import { FlashList } from '@shopify/flash-list';
import type { InfiniteData, UseInfiniteQueryResult, UseQueryResult } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { View } from 'react-native';

import { Card, ErrorState, ListItem, RefreshControl, Skeleton, Text } from '@/components';
import { DraftBanner } from '@/features/legal/DraftBanner';
import { TickBox } from '@/features/legal/TickBox';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Pieces that module screens share (R14, R15): sections, notices, documents, loaded lists. */

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" variant="heading" className="text-text">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Something to notice: a refusal, a note from Nexa, a deadline. */
export function Notice({
  title,
  body,
  icon = 'information-circle-outline',
  testID,
}: {
  title?: string;
  body: string;
  icon?: IconName;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="flex-row gap-3 rounded-md bg-surface-muted p-4" testID={testID}>
      <Ionicons name={icon} size={20} color={colors.text} accessible={false} />
      <View className="flex-1 gap-1">
        {title ? (
          <Text variant="label" className="text-text">
            {title}
          </Text>
        ) : null}
        <Text className="text-body-sm text-text">{body}</Text>
      </View>
    </View>
  );
}

/** Documents to accept: read each, then one tick (never pre-ticked). */
export function DocumentsTick({
  documents,
  label,
  ticked,
  onTick,
  testID,
}: {
  documents: LegalDocumentSummary[];
  /** What the tick says. */
  label: string;
  ticked: boolean;
  onTick: (ticked: boolean) => void;
  testID: string;
}) {
  return (
    <View className="gap-4" testID={testID}>
      {documents.some((d) => d.draft) ? <DraftBanner testID={`${testID}-draft`} /> : null}
      <Card flush className="px-4">
        {documents.map((d, i) => (
          <ListItem
            key={d.id}
            icon="document-text-outline"
            title={d.title}
            subtitle={`Read, version ${d.version}`}
            onPress={() =>
              router.push({
                pathname: '/legal/[id]',
                params: { id: d.id, version: String(d.version) },
              })
            }
            testID={`${testID}-${d.id}`}
            last={i === documents.length - 1}
          />
        ))}
      </Card>
      <TickBox checked={ticked} onChange={onTick} label={label} testID={`${testID}-tick`} />
    </View>
  );
}

function Failed({ query, testID }: { query: UseQueryResult<unknown>; testID: string }) {
  const offline = isOfflineError(query.error);
  return (
    <ErrorState
      error={query.error}
      variant={offline ? 'offline' : undefined}
      message={errorMessage(query.error)}
      onRetry={() => void query.refetch()}
      retrying={query.isFetching}
      testID={offline ? `${testID}-offline` : `${testID}-error`}
    />
  );
}

/** One thing from the server: its loading shape, error and offline states, then the content. */
export function Loaded<T>({
  query,
  testID,
  children,
}: {
  query: UseQueryResult<T>;
  testID: string;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) return <Failed query={query} testID={testID} />;
  return (
    <View className="gap-5 py-5" testID={`${testID}-loading`} accessibilityLabel="Loading">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-32 w-full rounded-lg" />
      <Skeleton className="h-40 w-full rounded-lg" />
    </View>
  );
}

type Page<T> = { data: T[]; nextCursor: string | null };

/** A paged list with every state. The server's order is kept as it is. */
export function PagedList<T>({
  query,
  keyOf = (item) => (item as { id: string }).id,
  header,
  empty,
  renderItem,
  testID,
}: {
  query: UseInfiniteQueryResult<InfiniteData<Page<T>>, Error>;
  /** What names one item (its `id`, unless it has another name for it). */
  keyOf?: (item: T) => string;
  header?: ReactElement;
  empty: ReactElement;
  renderItem: (item: T) => ReactElement;
  testID: string;
}) {
  const [pulling, setPulling] = useState(false);
  const items = query.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <FlashList<T>
      testID={`${testID}-list`}
      data={items}
      keyExtractor={keyOf}
      ListHeaderComponent={header}
      ListEmptyComponent={
        query.isPending ? (
          <View className="gap-3 px-5" testID={`${testID}-loading`} accessibilityLabel="Loading">
            <Skeleton className="h-40 w-full rounded-lg" />
            <Skeleton className="h-40 w-full rounded-lg" />
          </View>
        ) : query.isError ? (
          <Failed query={query as unknown as UseQueryResult<unknown>} testID={testID} />
        ) : (
          empty
        )
      }
      renderItem={({ item }) => renderItem(item)}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={async () => {
            setPulling(true);
            await query.refetch();
            setPulling(false);
          }}
        />
      }
      contentContainerStyle={{ paddingBottom: spacing[6] }}
    />
  );
}
