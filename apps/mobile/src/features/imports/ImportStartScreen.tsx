import type { ImportKind, ImportSourceId } from '@nexa/api-contract';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  ErrorState,
  ProgressBar,
  Screen,
  SelectionMark,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { api } from '@/lib/api/client';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';
import { isApiError } from '@nexa/api-contract';

import { copy } from './copy';
import { shareImportFile } from './import-file';
import { ImportFlowHeader, ImportsGate } from './ImportFlow';
import { chooseCsvFile } from './pick-csv';
import { uploadImportFile } from './upload-import-file';
import { useImportSources } from './use-imports';

type Phase =
  | { kind: 'idle' }
  | { kind: 'uploading'; name: string; percent: number }
  | { kind: 'starting'; name: string }
  | { kind: 'error'; message: string; code: string | null; importId: string | null };

/** /seller/imports/new?kind=products|customers[&consentId=] : step 1, choose the CSV. */
export function ImportStartScreen() {
  const params = useLocalSearchParams<{ kind?: string; consentId?: string }>();
  const kind: ImportKind = params.kind === 'customers' ? 'customers' : 'products';
  if (kind === 'customers' && !params.consentId) {
    // Consent comes before any customer upload (NDPA).
    return <Redirect href={'/seller/imports/customers' as never} />;
  }
  return (
    <ImportsGate kind={kind}>
      <StartBody kind={kind} consentId={params.consentId ?? null} />
    </ImportsGate>
  );
}

function StartBody({ kind, consentId }: { kind: ImportKind; consentId: string | null }) {
  const sources = useImportSources(kind);
  const [source, setSource] = useState<ImportSourceId>('nexa_template');
  const [help, setHelp] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [templateBusy, setTemplateBusy] = useState(false);
  // One key per file chosen: a retried start never makes two imports.
  const key = useRef(newIdempotencyKey('imp'));
  const busy = phase.kind === 'uploading' || phase.kind === 'starting';
  const selected = sources.data?.data.find((s) => s.id === source);

  async function pickAndUpload() {
    let picked;
    try {
      picked = await chooseCsvFile();
    } catch {
      toast.show(copy.errors.pickFailed, 'error');
      return;
    }
    if (picked.status !== 'picked') return;
    const file = picked.file;
    key.current = newIdempotencyKey('imp');
    setPhase({ kind: 'uploading', name: file.name, percent: 0 });
    try {
      const uploadId = await uploadImportFile(kind, file, consentId, (f) =>
        setPhase({ kind: 'uploading', name: file.name, percent: Math.round(f * 100) }),
      );
      setPhase({ kind: 'starting', name: file.name });
      const imp = await api.startImport({ kind, uploadId, source, consentId }, key.current);
      queryClient.setQueryData(queryKeys.importOne(imp.id), imp);
      void queryClient.invalidateQueries({ queryKey: queryKeys.importList });
      setPhase({ kind: 'idle' });
      router.replace({ pathname: '/seller/imports/[id]/map', params: { id: imp.id } } as never);
    } catch (error) {
      const details = isApiError(error)
        ? (error.details as { importId?: string } | undefined)
        : undefined;
      setPhase({
        kind: 'error',
        message: isOfflineError(error) ? copy.errors.offline : errorMessage(error),
        code: errorCode(error),
        importId: details?.importId ?? null,
      });
    }
  }

  async function downloadTemplate() {
    setTemplateBusy(true);
    try {
      const link = await api.getImportTemplate(kind);
      await shareImportFile(link);
    } catch (error) {
      toast.show(isOfflineError(error) ? copy.errors.offline : errorMessage(error), 'error');
    } finally {
      setTemplateBusy(false);
    }
  }

  let sourceList;
  if (sources.isPending) {
    sourceList = (
      <View className="gap-2" testID="import-sources-loading">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-12 w-full rounded-md" />
        ))}
      </View>
    );
  } else if (!sources.data) {
    sourceList = (
      <ErrorState
        variant={isOfflineError(sources.error) ? 'offline' : 'error'}
        message={errorMessage(sources.error)}
        onRetry={() => void sources.refetch()}
        retrying={sources.isFetching}
        testID="import-sources-error"
      />
    );
  } else {
    sourceList = (
      <View accessibilityRole="radiogroup" testID="import-sources">
        {sources.data.data.map((s) => (
          <Pressable
            key={s.id}
            onPress={() => setSource(s.id)}
            disabled={busy}
            accessibilityRole="radio"
            accessibilityState={{ selected: s.id === source, disabled: busy }}
            accessibilityLabel={s.confirmed ? s.name : `${s.name}, ${copy.start.unconfirmed}`}
            className="min-h-12 flex-row items-center gap-3 border-b border-border py-2"
            testID={`import-source-${s.id}`}>
            <SelectionMark kind="radio" selected={s.id === source} />
            <Text className="flex-1 text-body text-text">{s.name}</Text>
            {s.confirmed ? null : (
              <Badge
                label={copy.start.unconfirmed}
                variant="warning"
                testID={`import-source-${s.id}-unconfirmed`}
              />
            )}
          </Pressable>
        ))}
        {selected?.note ? (
          <Text className="pt-2 text-body-sm text-text-muted" testID="import-source-note">
            {selected.note}
          </Text>
        ) : null}
        <Button
          label={copy.start.howTo}
          variant="ghost"
          size="sm"
          className="mt-1 self-start"
          onPress={() => setHelp(true)}
          testID="import-source-help"
        />
      </View>
    );
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        <Button
          label={phase.kind === 'error' ? copy.start.chooseAgain : copy.start.choose}
          onPress={() => void pickAndUpload()}
          loading={busy}
          disabled={busy || !sources.data}
          fullWidth
          testID="import-choose-file"
        />
      }
      testID="import-start">
      <ImportFlowHeader
        kind={kind}
        step={kind === 'products' ? 1 : 2}
        title={copy.start.title[kind]}
        testID="import-start"
      />
      <View className="gap-5 px-5 py-4">
        <View className="gap-2">
          <Text
            className="font-display text-heading uppercase text-text"
            testID="import-start-headline">
            {kind === 'products' ? copy.start.headline : copy.start.customersHeadline}
          </Text>
          <Text className="text-body text-text-muted">
            {kind === 'products' ? copy.start.body : copy.start.customersBody}
          </Text>
        </View>

        {phase.kind === 'uploading' || phase.kind === 'starting' ? (
          <Card className="gap-2" testID="import-upload-progress">
            <Text
              className="text-body text-text"
              numberOfLines={1}
              accessibilityLiveRegion="polite">
              {phase.kind === 'uploading' ? copy.start.uploading(phase.name) : copy.start.reading}
            </Text>
            <ProgressBar
              percent={phase.kind === 'uploading' ? phase.percent : 100}
              testID="import-upload-bar"
            />
          </Card>
        ) : null}
        {phase.kind === 'error' ? (
          <Card className="gap-2 border-error" testID="import-upload-error">
            <Badge label={copy.start.fileProblem} variant="error" />
            <Text
              className="text-body text-text"
              accessibilityLiveRegion="polite"
              testID="import-upload-error-message">
              {phase.message}
            </Text>
            {phase.code === 'IMPORT_IN_PROGRESS' && phase.importId ? (
              <Button
                label={copy.errors.inProgress}
                variant="secondary"
                size="sm"
                className="self-start"
                onPress={() =>
                  router.push({
                    pathname: '/seller/imports/[id]',
                    params: { id: phase.importId! },
                  } as never)
                }
                testID="import-upload-error-open"
              />
            ) : null}
          </Card>
        ) : null}

        <Card className="gap-1">
          <Text variant="label" className="text-text">
            {copy.start.sourceTitle}
          </Text>
          <Text className="pb-1 text-body-sm text-text-muted">{copy.start.sourceHelp}</Text>
          {sourceList}
        </Card>

        <View className="gap-2">
          <Button
            label={copy.start.template}
            variant="secondary"
            onPress={() => void downloadTemplate()}
            loading={templateBusy}
            disabled={templateBusy}
            testID="import-template"
          />
          <Text className="text-caption text-text-muted" testID="import-limits">
            {copy.start.csvOnly} {copy.start.limits[kind]}
          </Text>
          <Button
            label={copy.start.help}
            variant="ghost"
            size="sm"
            className="self-start"
            onPress={() => router.push('/account/help' as never)}
            testID="import-help"
          />
        </View>
      </View>
      <Sheet
        visible={help}
        onClose={() => setHelp(false)}
        title={selected?.help.title ?? copy.start.howTo}
        testID="import-help-sheet">
        <View className="gap-3 pb-4">
          {selected?.note ? (
            <Badge label={copy.start.unconfirmed} variant="warning" className="self-start" />
          ) : null}
          {selected?.help.steps.map((step, i) => (
            <View key={step} className="flex-row gap-3">
              <Text className="font-display text-label text-text">{i + 1}</Text>
              <Text className="flex-1 text-body text-text">{step}</Text>
            </View>
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}
