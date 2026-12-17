import type { ImportConsentPurpose, ImportConsentText } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, ErrorState, Screen, SelectionMark, Skeleton, Text } from '@/components';
import { DraftBanner } from '@/features/legal/DraftBanner';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { ImportFlowHeader, ImportsGate } from './ImportFlow';
import { useImportConsentText, useRecordImportConsent } from './use-imports';

/**
 * The server's versioned consent words (DRAFT banner until the lawyer approves) and the one
 * box the seller ticks. Used before a customer upload and again before the invite email.
 */
export function ConsentBlock({
  text,
  checked,
  onToggle,
  testID,
}: {
  text: ImportConsentText;
  checked: boolean;
  onToggle: () => void;
  testID: string;
}) {
  return (
    <View className="gap-4" testID={testID}>
      {text.draft ? <DraftBanner testID={`${testID}-draft`} /> : null}
      <Text className="font-display text-subheading uppercase text-text" accessibilityRole="header">
        {text.title}
      </Text>
      {text.paragraphs.map((p, i) => (
        <Text key={i} className="text-body text-text">
          {p}
        </Text>
      ))}
      <Pressable
        onPress={onToggle}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={text.confirmLabel}
        className="min-h-12 flex-row items-start gap-3 rounded-md border border-border p-3"
        testID={`${testID}-confirm`}>
        <SelectionMark kind="checkbox" selected={checked} />
        <Text className="flex-1 text-body text-text">{text.confirmLabel}</Text>
      </Pressable>
      <Text className="text-caption text-text-muted">{copy.consent.version(text.version)}</Text>
    </View>
  );
}

/** Loads the server's words for a purpose; skeleton, error and offline states included. */
export function useConsent(purpose: ImportConsentPurpose, enabled = true) {
  const text = useImportConsentText(purpose, enabled);
  const record = useRecordImportConsent();
  const [checked, setChecked] = useState(false);
  return {
    text,
    record,
    checked,
    toggle: () => setChecked((c) => !c),
    reset: () => setChecked(false),
  };
}

export function ConsentLoading({
  text,
  testID,
}: {
  text: ReturnType<typeof useImportConsentText>;
  testID: string;
}) {
  if (text.isPending) {
    return (
      <View className="gap-3" testID={`${testID}-loading`}>
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-20 w-full rounded-lg" />
        <Skeleton className="h-14 w-full rounded-lg" />
      </View>
    );
  }
  return (
    <ErrorState
      variant={isOfflineError(text.error) ? 'offline' : 'error'}
      message={errorMessage(text.error)}
      onRetry={() => void text.refetch()}
      retrying={text.isFetching}
      testID={`${testID}-error`}
    />
  );
}

/** /seller/imports/customers : step 1 of the customers path, consent before any upload. */
export function ImportConsentScreen() {
  return (
    <ImportsGate kind="customers">
      <ConsentBody />
    </ImportsGate>
  );
}

function ConsentBody() {
  const c = useConsent('customer_upload');
  const t = c.text.data;

  function next() {
    if (!t) return;
    c.record.mutate(
      { purpose: 'customer_upload', textVersion: t.version, confirmed: true, importId: null },
      {
        onSuccess: (consent) =>
          router.replace({
            pathname: '/seller/imports/new',
            params: { kind: 'customers', consentId: consent.id },
          } as never),
        onError: (error) =>
          toast.show(isOfflineError(error) ? copy.errors.offline : errorMessage(error), 'error'),
      },
    );
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        <Button
          label={copy.consent.continue}
          onPress={next}
          loading={c.record.isPending}
          disabled={!t || !c.checked || c.record.isPending}
          fullWidth
          testID="import-consent-next"
        />
      }
      testID="import-consent">
      <ImportFlowHeader
        kind="customers"
        step={1}
        title={copy.consent.screenTitle}
        testID="import-consent"
      />
      <View className="px-5 py-4">
        {t ? (
          <ConsentBlock
            text={t}
            checked={c.checked}
            onToggle={c.toggle}
            testID="import-consent-text"
          />
        ) : (
          <ConsentLoading text={c.text} testID="import-consent" />
        )}
      </View>
    </Screen>
  );
}
