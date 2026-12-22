import type { ImportItemResults, ImportTodoItem, Money } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { parseNairaToKobo } from '@nexa/ui';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Screen,
  SelectionMark,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { useCategories } from '@/features/onboarding/use-categories';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { formatKobo } from '@/lib/money';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { ImportFlowHeader, ImportsGate } from './ImportFlow';
import { openEditor } from './ImportReport';
import { useBulkUpdateImportDrafts, useImportTodo, usePublishImportDrafts } from './use-imports';

/**
 * /seller/imports/[id]/finish : "Finish your imported products". The server says what each
 * draft misses, whether it's ready and the "12 of 47 ready to publish" line; the app only
 * selects, sends one price or category for many, and publishes through the normal F4 checks.
 */
export function ImportFinishScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  return (
    <ImportsGate kind="products">
      <FinishBody id={id} />
    </ImportsGate>
  );
}

type Ask = 'price' | 'category' | null;

function FinishBody({ id }: { id: string }) {
  const todo = useImportTodo(id);
  const bulk = useBulkUpdateImportDrafts(id);
  const publish = usePublishImportDrafts(id);
  const [picked, setPicked] = useState<string[]>([]);
  const [ask, setAsk] = useState<Ask>(null);
  const [result, setResult] = useState<ImportItemResults | null>(null);
  // One key per Publish tap; a retry after a lost answer re-uses it.
  const key = useRef(newIdempotencyKey('impp'));

  const items = todo.data?.pages.flatMap((p) => p.data) ?? [];
  const totals = todo.data?.pages.at(-1)?.totals ?? null;
  const present = new Set(items.map((i) => i.productId));
  const selected = picked.filter((p) => present.has(p));
  const busy = bulk.isPending || publish.isPending;

  function toggle(productId: string) {
    setPicked((s) =>
      s.includes(productId) ? s.filter((x) => x !== productId) : [...s, productId],
    );
  }

  function failed(error: unknown) {
    toast.show(isOfflineError(error) ? copy.errors.offline : errorMessage(error), 'error');
  }

  function sendPrice(productIds: string[], price: Money, after?: () => void) {
    bulk.mutate(
      { productIds, price },
      {
        onSuccess: (r) => {
          after?.();
          setResult(r);
        },
        onError: failed,
      },
    );
  }

  function sendCategory(categorySlug: string) {
    bulk.mutate(
      { productIds: selected, categorySlug },
      {
        onSuccess: (r) => {
          setAsk(null);
          setResult(r);
        },
        onError: failed,
      },
    );
  }

  function doPublish() {
    publish.mutate(
      { productIds: selected, key: key.current },
      {
        onSuccess: (r) => {
          key.current = newIdempotencyKey('impp');
          setResult(r);
        },
        onError: (error) => {
          if (!isOfflineError(error)) key.current = newIdempotencyKey('impp');
          failed(error);
        },
      },
    );
  }

  let body;
  if (todo.isPending) {
    body = (
      <View className="gap-3" testID="import-finish-loading">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
      </View>
    );
  } else if (todo.isError) {
    body = (
      <ErrorState
        variant={isOfflineError(todo.error) ? 'offline' : 'error'}
        message={errorMessage(todo.error)}
        onRetry={() => void todo.refetch()}
        retrying={todo.isFetching}
        testID="import-finish-error"
      />
    );
  } else if (items.length === 0) {
    body = (
      <EmptyState
        icon="checkmark-done-outline"
        title={copy.finish.emptyTitle}
        description={copy.finish.emptyBody}
        testID="import-finish-empty"
      />
    );
  } else {
    body = (
      <View className="gap-4">
        <Text className="text-body text-text-muted">{copy.finish.intro}</Text>
        {totals ? (
          <Text
            className="font-display text-subheading uppercase text-text"
            accessibilityLiveRegion="polite"
            testID="import-finish-progress">
            {totals.progressLabel}
          </Text>
        ) : null}
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="flex-1 text-body-sm text-text-muted" testID="import-finish-selected">
            {copy.finish.selected(selected.length)}
          </Text>
          <Button
            label={selected.length ? copy.finish.clear : copy.finish.selectAll}
            variant="ghost"
            size="sm"
            onPress={() =>
              setPicked(selected.length ? [] : items.filter((i) => i.ready).map((i) => i.productId))
            }
            testID="import-finish-select-all"
          />
        </View>
        <View className="flex-row gap-2">
          <Button
            label={copy.finish.setPrice}
            variant="secondary"
            size="sm"
            className="flex-1"
            disabled={selected.length === 0 || busy}
            onPress={() => setAsk('price')}
            testID="import-finish-set-price"
          />
          <Button
            label={copy.finish.setCategory}
            variant="secondary"
            size="sm"
            className="flex-1"
            disabled={selected.length === 0 || busy}
            onPress={() => setAsk('category')}
            testID="import-finish-set-category"
          />
        </View>
        {items.map((item) => (
          <TodoCard
            key={item.productId}
            item={item}
            selected={selected.includes(item.productId)}
            onToggle={() => toggle(item.productId)}
            onUseSuggested={(price) => sendPrice([item.productId], price)}
            busy={busy}
          />
        ))}
        {todo.hasNextPage ? (
          <Button
            label={copy.report.more}
            variant="ghost"
            size="sm"
            onPress={() => void todo.fetchNextPage()}
            loading={todo.isFetchingNextPage}
            testID="import-finish-more"
          />
        ) : null}
      </View>
    );
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        items.length > 0 ? (
          <Button
            label={copy.finish.publish(selected.length)}
            onPress={doPublish}
            loading={publish.isPending}
            disabled={selected.length === 0 || busy}
            fullWidth
            testID="import-finish-publish"
          />
        ) : undefined
      }
      testID="import-finish">
      <ImportFlowHeader
        kind="products"
        step={null}
        title={copy.finish.title}
        testID="import-finish"
      />
      <View className="px-5 py-4">{body}</View>
      <PriceSheet
        visible={ask === 'price'}
        count={selected.length}
        busy={bulk.isPending}
        onClose={() => setAsk(null)}
        onSave={(price) => sendPrice(selected, price, () => setAsk(null))}
      />
      <CategorySheet
        visible={ask === 'category'}
        count={selected.length}
        busy={bulk.isPending}
        onClose={() => setAsk(null)}
        onPick={sendCategory}
      />
      <Sheet
        visible={!!result}
        onClose={() => setResult(null)}
        title={copy.finish.resultTitle}
        testID="import-finish-result">
        <View className="gap-3 pb-4">
          <Text className="font-display text-label uppercase text-text" testID="import-result-text">
            {result?.summary}
          </Text>
          {result?.results.map((r) => (
            <View key={r.productId} className="gap-0.5 border-b border-border py-2">
              <Text className="text-body text-text" numberOfLines={2}>
                {r.title}
              </Text>
              <Text className="text-body-sm text-text-muted">{r.message}</Text>
            </View>
          ))}
          <Button
            label={copy.finish.resultClose}
            variant="secondary"
            onPress={() => setResult(null)}
            testID="import-finish-result-close"
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function TodoCard({
  item,
  selected,
  onToggle,
  onUseSuggested,
  busy,
}: {
  item: ImportTodoItem;
  selected: boolean;
  onToggle: () => void;
  onUseSuggested: (price: Money) => void;
  busy: boolean;
}) {
  const { colors } = useTheme();
  const t = `import-todo-${item.productId}`;
  const original =
    item.originalPrice && item.originalPrice.currency !== 'NGN' ? item.originalPrice.text : null;
  return (
    <Card className="gap-3" testID={t}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={copy.finish.select(item.title)}
        className="min-h-12 flex-row items-center gap-3"
        testID={`${t}-select`}>
        <SelectionMark kind="checkbox" selected={selected} />
        <Text className="flex-1 font-display text-label text-text" numberOfLines={2}>
          {item.title}
        </Text>
        {item.ready ? (
          <Badge label={copy.finish.readyBadge} variant="success" testID={`${t}-ready`} />
        ) : null}
      </Pressable>
      <Text className="text-body-sm text-text" testID={`${t}-price`}>
        {[
          item.price ? formatKobo(item.price.amountKobo) : copy.finish.noPrice,
          item.categoryName ?? copy.finish.noCategory,
        ].join(' · ')}
      </Text>
      {original ? (
        <Text className="text-body-sm text-text-muted">{copy.report.originalPrice(original)}</Text>
      ) : null}
      {item.suggestedPrice ? (
        <View className="gap-2 rounded-md bg-surface-muted p-3" testID={`${t}-suggested`}>
          <Text className="text-body-sm text-text">{item.suggestedPrice.label}</Text>
          <Button
            label={copy.finish.useSuggested(formatKobo(item.suggestedPrice.price.amountKobo))}
            variant="secondary"
            size="sm"
            className="self-start"
            disabled={busy}
            onPress={() => onUseSuggested(item.suggestedPrice!.price)}
            testID={`${t}-use-suggested`}
          />
        </View>
      ) : null}
      {item.missing.length ? (
        <View testID={`${t}-missing`}>
          <Text className="font-display text-overline uppercase text-text-muted">
            {copy.finish.stillToDo}
          </Text>
          {item.missing.map((m) => (
            <Pressable
              key={m.code}
              onPress={() => openEditor(item.productId, m.step)}
              accessibilityRole="button"
              accessibilityLabel={m.label}
              className="min-h-12 flex-row items-center gap-3 border-b border-border py-2"
              testID={`${t}-fix-${m.code}`}>
              <Text className="flex-1 text-body text-text">{m.label}</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function PriceSheet({
  visible,
  count,
  busy,
  onClose,
  onSave,
}: {
  visible: boolean;
  count: number;
  busy: boolean;
  onClose: () => void;
  onSave: (price: Money) => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | undefined>();
  function save() {
    // Reading what the seller typed, not working out a price: the server checks the minimum.
    const amountKobo = parseNairaToKobo(text);
    if (amountKobo === null) {
      setError(copy.finish.priceInvalid);
      return;
    }
    setError(undefined);
    onSave({ amountKobo, currency: 'NGN' });
  }
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={copy.finish.priceTitle(count)}
      testID="import-finish-price-sheet">
      <View className="gap-3 pb-4">
        <Input
          label={copy.finish.priceLabel}
          kind="amount"
          prefix="₦"
          value={text}
          onChangeText={setText}
          helper={copy.finish.priceHelp}
          error={error}
          testID="import-finish-price-input"
        />
        <Button
          label={copy.finish.priceSave}
          onPress={save}
          loading={busy}
          disabled={busy || text.trim() === ''}
          testID="import-finish-price-save"
        />
      </View>
    </Sheet>
  );
}

function CategorySheet({
  visible,
  count,
  busy,
  onClose,
  onPick,
}: {
  visible: boolean;
  count: number;
  busy: boolean;
  onClose: () => void;
  onPick: (slug: string) => void;
}) {
  const categories = useCategories();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={copy.finish.categoryTitle(count)}
      testID="import-finish-category-sheet">
      <View className="pb-4">
        {categories.isPending ? (
          <Skeleton className="h-12 w-full rounded-lg" />
        ) : categories.isError ? (
          <ErrorState
            variant={isOfflineError(categories.error) ? 'offline' : 'error'}
            message={errorMessage(categories.error)}
            onRetry={() => void categories.refetch()}
            testID="import-finish-category-error"
          />
        ) : (
          categories.data.map((c) => (
            <Pressable
              key={c.slug}
              onPress={() => onPick(c.slug)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={c.name}
              className="min-h-12 justify-center border-b border-border py-2"
              testID={`import-finish-category-${c.slug}`}>
              <Text className="text-body text-text">{c.name}</Text>
            </Pressable>
          ))
        )}
      </View>
    </Sheet>
  );
}
