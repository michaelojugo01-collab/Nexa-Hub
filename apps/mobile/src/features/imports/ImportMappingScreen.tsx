import type {
  ImportCategoryMapping,
  ImportField,
  ImportFieldMapping,
  ImportPreview,
  ImportPreviewRow,
} from '@nexa/api-contract';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  ErrorState,
  Screen,
  SelectionMark,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { ImportFlowHeader, ImportsGate } from './ImportFlow';
import { OutcomeBadge } from './OutcomeBadge';
import { useImport, useImportPreview, useSaveImportMapping } from './use-imports';

/** /seller/imports/[id]/map : match columns and categories, with the server's first rows. */
export function ImportMappingScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const imp = useImport(id);
  const kind = imp.data?.kind ?? 'products';
  if (imp.data && imp.data.status !== 'ready_for_review') {
    return <Redirect href={{ pathname: '/seller/imports/[id]', params: { id } } as never} />;
  }
  return (
    <ImportsGate kind={kind}>
      <MappingBody id={id} />
    </ImportsGate>
  );
}

type Picker =
  { type: 'field'; field: ImportField; label: string } | { type: 'category'; value: string };

function MappingBody({ id }: { id: string }) {
  const preview = useImportPreview(id);
  const save = useSaveImportMapping(id);
  const [picker, setPicker] = useState<Picker | null>(null);
  const p = preview.data;
  const kind = p?.kind ?? 'products';

  function send(
    p: ImportPreview,
    mapping: ImportFieldMapping[],
    categories?: { value: string; categorySlug: string | null }[],
  ) {
    save.mutate(
      { mapping, ...(categories ? { categories } : {}), expectedVersion: p.version },
      {
        onError: (error) => {
          if (errorCode(error) === 'VERSION_CONFLICT') void preview.refetch();
          toast.show(isOfflineError(error) ? copy.errors.offline : errorMessage(error), 'error');
        },
      },
    );
  }

  function chooseColumn(field: ImportField, column: string | null) {
    if (!p) return;
    // A column fills one field: picking it here takes it off the other field.
    const mapping = p.mapping.map((m) =>
      m.field === field
        ? { field, column }
        : m.column === column && column
          ? { ...m, column: null }
          : m,
    );
    send(p, mapping);
    setPicker(null);
  }

  function chooseCategory(value: string, categorySlug: string | null) {
    if (!p) return;
    send(p, p.mapping, [{ value, categorySlug }]);
    setPicker(null);
  }

  let body;
  if (preview.isPending) {
    body = (
      <View className="gap-3" testID="import-map-loading">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 w-full rounded-lg" />
        ))}
      </View>
    );
  } else if (!p) {
    body = (
      <ErrorState
        variant={isOfflineError(preview.error) ? 'offline' : 'error'}
        message={errorMessage(preview.error)}
        onRetry={() => void preview.refetch()}
        retrying={preview.isFetching}
        testID="import-map-error"
      />
    );
  } else {
    body = (
      <View className="gap-5">
        <View className="gap-1">
          <Text className="text-body text-text-muted">{copy.map.intro}</Text>
          <Text className="text-caption text-text-muted" testID="import-map-detected">
            {copy.map.detected(
              p.detected.encoding,
              copy.map.separator[p.detected.separator] ?? p.detected.separator,
              p.detected.rows,
            )}
          </Text>
        </View>
        <View className="gap-2" testID="import-map-fields">
          {p.fields.map((f) => {
            const column = p.mapping.find((m) => m.field === f.field)?.column ?? null;
            const samples =
              p.columns.find((c) => c.header === column)?.samples.filter(Boolean) ?? [];
            return (
              <Pressable
                key={f.field}
                onPress={() => setPicker({ type: 'field', field: f.field, label: f.label })}
                disabled={save.isPending}
                accessibilityRole="button"
                accessibilityLabel={`${f.label}${f.required ? `, ${copy.map.required}` : ''}: ${column ?? copy.map.notInFile}`}
                accessibilityHint={copy.map.choose}
                className="min-h-12 gap-1 rounded-lg border border-border bg-surface p-3"
                testID={`import-map-field-${f.field}`}>
                <View className="flex-row items-center gap-2">
                  <Text variant="label" className="flex-1 text-text">
                    {f.label}
                  </Text>
                  {f.required ? (
                    <Badge label={copy.map.required} variant="neutral" icon={null} />
                  ) : null}
                </View>
                <Text
                  className={column ? 'text-body text-text' : 'text-body text-text-muted'}
                  testID={`import-map-field-${f.field}-column`}>
                  {column ?? copy.map.notInFile}
                </Text>
                {samples.length ? (
                  <Text className="text-caption text-text-muted" numberOfLines={1}>
                    {samples.join(' · ')}
                  </Text>
                ) : f.help && !column ? (
                  <Text className="text-caption text-text-muted">{f.help}</Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {p.categories.length ? (
          <View className="gap-2" testID="import-map-categories">
            <Text
              className="font-display text-subheading uppercase text-text"
              accessibilityRole="header">
              {copy.map.categories}
            </Text>
            <Text className="text-body-sm text-text-muted">{copy.map.categoriesHelp}</Text>
            {p.categories.map((c, i) => (
              <CategoryRow
                key={c.value}
                c={c}
                index={i}
                disabled={save.isPending}
                onPress={() => setPicker({ type: 'category', value: c.value })}
              />
            ))}
          </View>
        ) : null}

        <View className="gap-2" testID="import-map-preview">
          <Text
            className="font-display text-subheading uppercase text-text"
            accessibilityRole="header">
            {copy.map.preview}
          </Text>
          <Text className="text-body-sm text-text-muted">{copy.map.previewHelp}</Text>
          {p.sample.map((row) => (
            <SampleRow key={row.rowNumber} row={row} kind={kind} />
          ))}
        </View>
      </View>
    );
  }

  const fieldPicker = picker?.type === 'field' && p ? picker : null;
  const categoryPicker = picker?.type === 'category' && p ? picker : null;
  const currentColumn = fieldPicker
    ? (p?.mapping.find((m) => m.field === fieldPicker.field)?.column ?? null)
    : null;
  const currentCategory = categoryPicker
    ? p?.categories.find((c) => c.value === categoryPicker.value)
    : undefined;

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        <Button
          label={save.isPending ? copy.map.saving : copy.map.next}
          onPress={() =>
            router.push({ pathname: '/seller/imports/[id]/check', params: { id } } as never)
          }
          disabled={!p || save.isPending}
          fullWidth
          testID="import-map-next"
        />
      }
      testID="import-map">
      <ImportFlowHeader
        kind={kind}
        step={kind === 'products' ? 2 : 3}
        title={copy.map.title}
        testID="import-map"
      />
      <View className="px-5 py-4">{body}</View>
      <Sheet
        visible={!!fieldPicker}
        onClose={() => setPicker(null)}
        title={fieldPicker ? copy.map.pickTitle(fieldPicker.label) : ''}
        testID="import-map-column-sheet">
        <View accessibilityRole="radiogroup" className="pb-4">
          {[...(p?.columns ?? []), null].map((c) => {
            const header = c?.header ?? null;
            const label = header ?? copy.map.notInFile;
            return (
              <Pressable
                key={header ?? '__none'}
                onPress={() => fieldPicker && chooseColumn(fieldPicker.field, header)}
                accessibilityRole="radio"
                accessibilityState={{ selected: header === currentColumn }}
                accessibilityLabel={label}
                className="min-h-12 flex-row items-center gap-3 border-b border-border py-2"
                testID={`import-map-column-${header ?? 'none'}`}>
                <SelectionMark kind="radio" selected={header === currentColumn} />
                <View className="flex-1">
                  <Text className="text-body text-text">{label}</Text>
                  {c?.samples.filter(Boolean).length ? (
                    <Text className="text-caption text-text-muted" numberOfLines={1}>
                      {c.samples.filter(Boolean).join(' · ')}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
      <Sheet
        visible={!!categoryPicker}
        onClose={() => setPicker(null)}
        title={categoryPicker ? copy.map.pickCategory(categoryPicker.value) : ''}
        testID="import-map-category-sheet">
        <View accessibilityRole="radiogroup" className="pb-4">
          {[...(p?.categoryChoices ?? []), null].map((choice) => {
            const slug = choice?.slug ?? null;
            const selected = (currentCategory?.categorySlug ?? null) === slug;
            return (
              <Pressable
                key={slug ?? '__later'}
                onPress={() => categoryPicker && chooseCategory(categoryPicker.value, slug)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={choice?.name ?? copy.map.leaveForLater}
                className="min-h-12 flex-row items-center gap-3 border-b border-border py-2"
                testID={`import-map-category-${slug ?? 'later'}`}>
                <SelectionMark kind="radio" selected={selected} />
                <Text className="flex-1 text-body text-text">
                  {choice?.name ?? copy.map.leaveForLater}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </Screen>
  );
}

function CategoryRow({
  c,
  index,
  disabled,
  onPress,
}: {
  c: ImportCategoryMapping;
  index: number;
  disabled: boolean;
  onPress: () => void;
}) {
  const content = (
    <>
      <View className="flex-1 gap-0.5">
        <Text className="text-body text-text">{c.value}</Text>
        <Text className="text-caption text-text-muted">
          {copy.map.rowsCount(c.rows)}
          {c.note ? ` · ${c.note}` : ''}
        </Text>
      </View>
      {c.prohibited ? (
        <Badge label={copy.map.willSkip} variant="error" />
      ) : c.categoryName ? (
        <Text className="max-w-1/2 text-body-sm text-text" numberOfLines={2}>
          {c.categoryName}
        </Text>
      ) : (
        <Badge label={copy.map.noMatch} variant="warning" />
      )}
    </>
  );
  if (c.prohibited) {
    // Prohibited is the server's decision: nothing to choose.
    return (
      <View
        className="min-h-12 flex-row items-center gap-3 border-b border-border py-2"
        testID={`import-map-category-row-${index}`}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${c.value}: ${c.categoryName ?? copy.map.noMatch}`}
      className="min-h-12 flex-row items-center gap-3 border-b border-border py-2"
      testID={`import-map-category-row-${index}`}>
      {content}
    </Pressable>
  );
}

/** One row as the server will import it (title, naira price or the original, outcome). */
export function SampleRow({
  row,
  kind,
}: {
  row: ImportPreviewRow;
  kind: 'products' | 'customers';
}) {
  return (
    <Card className="gap-1" testID={`import-sample-${row.rowNumber}`}>
      <View className="flex-row items-start gap-2">
        <Text className="flex-1 font-display text-label text-text" numberOfLines={2}>
          {row.title ?? copy.check.noTitle}
        </Text>
        <OutcomeBadge outcome={row.outcome} />
      </View>
      {kind === 'products' && row.outcome !== 'skipped' ? (
        <Text className="text-body-sm text-text-muted">
          {[
            row.priceText ?? copy.map.noPrice,
            row.originalPrice ? copy.map.original(row.originalPrice.text) : null,
            row.categoryName,
            row.typeName,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ) : null}
      {row.reasons.map((r) => (
        <Text key={r.code} className="text-body-sm text-text">
          {r.message}
        </Text>
      ))}
    </Card>
  );
}
