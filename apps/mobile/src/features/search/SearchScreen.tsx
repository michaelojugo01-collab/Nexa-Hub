import Ionicons from '@expo/vector-icons/Ionicons';
import type { SearchKind, SearchSuggestion } from '@nexa/api-contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { ErrorState, Screen, Skeleton, Text } from '@/components';
import { CategoryTiles } from '@/features/discover/CategoryPills';
import { openCategory, openStore } from '@/features/discover/navigation';
import { SectionHeader } from '@/features/discover/SectionHeader';
import { useCategories } from '@/features/onboarding/use-categories';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { cn } from '@/lib/cn';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { useTheme } from '@/theme/ThemeProvider';
import { useGuideScreen } from '@/features/guidance/guide';

import { ProductResults } from './ProductResults';
import { useRecentSearches } from './recent-searches';
import {
  clearedParams,
  parseSearchParams,
  toRouteParams,
  type SearchFilters,
  type SearchRouteParams,
} from './search-params';
import { StoreResults } from './StoreResults';
import { canSearch, useProductSearch, useSearchSuggestions, useStoreSearch } from './use-search';

/** About 300 ms after the last key press, the query goes to the route (and the server). */
export const SEARCH_DEBOUNCE_MS = 300;

function Suggestions({
  items,
  onPick,
}: {
  items: SearchSuggestion[];
  onPick: (s: SearchSuggestion) => void;
}) {
  const { colors } = useTheme();
  if (!items.length) return null;
  const icon = { query: 'search', category: 'grid-outline', store: 'storefront-outline' } as const;
  return (
    <View className="border-b border-border bg-surface" testID="search-suggestions">
      {items.map((s, i) => (
        <Pressable
          key={`${s.kind}-${s.text}-${i}`}
          onPress={() => onPick(s)}
          accessibilityRole="button"
          accessibilityLabel={
            s.kind === 'query'
              ? `Search for ${s.text}`
              : `${s.kind === 'store' ? 'Store' : 'Category'}: ${s.text}`
          }
          testID={`search-suggestion-${i}`}
          className="h-12 flex-row items-center gap-3 px-5 active:bg-surface-muted">
          <Ionicons name={icon[s.kind]} size={18} color={colors.textMuted} />
          <Text className="flex-1 text-base text-text" numberOfLines={1}>
            {s.text}
          </Text>
          {s.kind !== 'query' ? (
            <Text className="text-xs text-text-subtle">
              {s.kind === 'store' ? 'Store' : 'Category'}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

function StartPanel({ onPick }: { onPick: (q: string) => void }) {
  const { colors } = useTheme();
  const recent = useRecentSearches();
  const categories = useCategories();
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="pb-8">
      {recent.items.length ? (
        <View testID="search-recent">
          <View className="flex-row items-center justify-between px-5 pb-2 pt-4">
            <Text accessibilityRole="header" className="text-lg font-display text-text">
              Recent searches
            </Text>
            <Pressable
              onPress={recent.clear}
              accessibilityRole="button"
              accessibilityLabel="Clear recent searches"
              hitSlop={12}
              testID="search-recent-clear">
              <Text className="text-sm font-display text-text-muted">Clear</Text>
            </Pressable>
          </View>
          {recent.items.map((q) => (
            <View key={q} className="h-12 flex-row items-center px-5">
              <Pressable
                onPress={() => onPick(q)}
                accessibilityRole="button"
                accessibilityLabel={`Search for ${q}`}
                className="flex-1 flex-row items-center gap-3"
                testID={`search-recent-${q}`}>
                <Ionicons name="time-outline" size={18} color={colors.textMuted} />
                <Text className="flex-1 text-base text-text" numberOfLines={1}>
                  {q}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => recent.remove(q)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${q} from recent searches`}
                hitSlop={12}>
                <Ionicons name="close" size={18} color={colors.textSubtle} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {!categories.data && categories.isError ? (
        <ErrorState
          error={categories.error}
          message={isOfflineError(categories.error) ? undefined : errorMessage(categories.error)}
          onRetry={() => void categories.refetch()}
          retrying={categories.isRefetching}
          testID="search-start-error"
        />
      ) : categories.isPending ? (
        <View className="gap-3 px-5 py-4" testID="search-start-loading">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </View>
      ) : null}
      {categories.data?.length ? (
        <View testID="search-popular-categories">
          <SectionHeader title="Popular categories" />
          <CategoryTiles
            categories={categories.data}
            testID="search-categories"
            onPress={(c) => openCategory(c.slug, 'search')}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

/**
 * Search (F10). The query, tab, filters and sort live in the route parameters, so Back returns
 * to the same results and a link can open a search. Typing updates the route about 300 ms
 * after the last key press; each change is a new request and the old one is cancelled.
 */
export function SearchScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<SearchRouteParams>();
  const { filters, kind } = useMemo(() => parseSearchParams(params), [params]);
  const guideVisit = useGuideScreen('search');
  const [text, setText] = useState(filters.q);
  const [focused, setFocused] = useState(!filters.q);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const addRecent = useRecentSearches((s) => s.add);
  const debounced = useDebouncedValue(text, SEARCH_DEBOUNCE_MS);

  const setRoute = (next: SearchFilters, nextKind: SearchKind = kind) =>
    router.setParams({
      // Every key is sent so a removed filter is cleared ('' = not set).
      ...clearedParams,
      ...toRouteParams(next, nextKind),
    });

  // The route changed from outside (a suggestion, Back, a link): follow it.
  const [routeQ, setRouteQ] = useState(filters.q);
  if (routeQ !== filters.q) {
    setRouteQ(filters.q);
    if (text.trim() !== filters.q.trim()) setText(filters.q);
  }

  // Typing: send the (debounced) query; a new query is never "exact".
  useEffect(() => {
    const q = debounced.trim();
    if (q !== filters.q.trim()) setRoute({ ...filters, q, exact: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const suggestions = useSearchSuggestions(debounced, focused && debounced.trim().length > 0);

  const commit = (q: string) => {
    const clean = q.trim();
    setText(clean);
    setFocused(false);
    input.current?.blur();
    addRecent(clean);
    setRoute({ ...filters, q: clean, exact: false });
  };

  const pickSuggestion = (s: SearchSuggestion) => {
    if (s.kind === 'category' && s.categorySlug) {
      addRecent(text);
      return openCategory(s.categorySlug, 'suggestion');
    }
    if (s.kind === 'store' && s.storeSlug) {
      addRecent(text);
      return openStore(s.storeSlug, 'search');
    }
    commit(s.text);
  };

  // The active tab's first page has both totals (same query key as the list: no extra request).
  const productPages = useProductSearch(filters, kind === 'products');
  const storePages = useStoreSearch(filters, kind === 'stores');
  const counts = (kind === 'products' ? productPages : storePages).data?.pages[0]?.counts;

  const browsing =
    !!filters.category ||
    !!filters.type ||
    !!filters.campus ||
    !!filters.verifiedStudents ||
    !!filters.campusDelivery;
  const showStart = !text.trim() && !browsing;
  // R7: browsing by campus alone lists products only (stores can't be filtered by campus).
  const productsOnly = kind === 'products' && !canSearch(filters, 'stores');
  const onOpened = () => addRecent(filters.q);

  const label = (name: string, n: number | undefined) =>
    n === undefined ? name : `${name} (${n.toLocaleString('en-NG')})`;
  const tabs: { key: SearchKind; label: string }[] = [
    { key: 'products', label: label('Products', counts?.products) },
    { key: 'stores', label: label('Stores', counts?.stores) },
  ];

  return (
    <Screen padded={false} testID="search-screen">
      <View className="h-14 flex-row items-center gap-2 px-5">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={12}
          testID="search-back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <View className="h-12 flex-1 flex-row items-center gap-2 rounded-full border border-border bg-surface-muted px-3">
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            ref={input}
            value={text}
            onChangeText={(t) => {
              setText(t);
              setFocused(true);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={() => commit(text)}
            autoFocus={!filters.q && !browsing}
            placeholder="Search products and stores"
            placeholderTextColor={colors.textSubtle}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            maxLength={100}
            accessibilityLabel="Search products and stores"
            testID="search-input"
            className="min-w-0 flex-1 text-base text-text"
          />
          {text ? (
            <Pressable
              onPress={() => {
                setText('');
                setFocused(true);
                input.current?.focus();
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={12}
              testID="search-clear">
              <Ionicons name="close-circle" size={18} color={colors.textSubtle} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {focused && text.trim() ? (
        <Suggestions items={suggestions.data ?? []} onPick={pickSuggestion} />
      ) : null}

      {showStart ? (
        <StartPanel onPick={commit} />
      ) : (
        <View className="flex-1">
          {productsOnly ? null : (
            <View className="flex-row gap-2 px-5 pb-2" accessibilityRole="tablist">
              {tabs.map((t) => (
                <Pressable
                  key={t.key}
                  onPress={() => setRoute(filters, t.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: kind === t.key }}
                  hitSlop={4}
                  testID={`search-tab-${t.key}`}
                  className={cn(
                    'h-10 flex-1 items-center justify-center rounded-full border',
                    kind === t.key ? 'border-primary bg-primary' : 'border-border bg-surface',
                  )}>
                  <Text
                    className={cn(
                      'text-sm font-display',
                      kind === t.key ? 'text-text-inverse' : 'text-text',
                    )}>
                    {t.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          {kind === 'products' ? (
            <ProductResults
              guideVisit={guideVisit}
              filters={filters}
              onChange={(next) => setRoute(next)}
              onOpened={onOpened}
              testID="search-products"
            />
          ) : (
            <StoreResults
              filters={filters}
              onChange={(next) => setRoute(next)}
              onOpened={onOpened}
              testID="search-stores"
            />
          )}
        </View>
      )}
    </Screen>
  );
}
