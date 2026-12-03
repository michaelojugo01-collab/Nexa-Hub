import type { Tier1Request, Verification } from '@nexa/api-contract';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';

import { Badge, Button, Card, ErrorState, Input, Screen, Skeleton } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { useSecureScreen } from '@/features/library/use-secure-screen';
import { formatLegalDate } from '@/features/legal/use-legal';
import { isOfflineError } from '@/lib/api/error-message';

import { copy, type Tier1ResultCode } from './copy';
import { dobToIso, formatDobInput, sendTier1Request } from './tier1-request';
import { applyVerification, useVerification } from './use-verification';

type IdType = Tier1Request['idType'];

/** What the last attempt returned: the server's code and words, never the number. */
type Outcome = { code: Tier1ResultCode; message: string | null; retryAt?: string | null };

const RESULT_CODES = new Set<string>([
  'KYC_NAME_MISMATCH',
  'KYC_DOB_MISMATCH',
  'KYC_INVALID_NUMBER',
  'KYC_ALREADY_USED',
  'KYC_VENDOR_DOWN',
  'KYC_ATTEMPTS_EXCEEDED',
]);

/**
 * /seller/verification/tier1 — BVN or NIN check.
 *
 * The number and date of birth live only in this screen's state. They are cleared when the
 * screen loses focus, when the app goes to the background and as soon as they are sent; after
 * that only the server's masked number is shown. Screenshots are blocked on Android
 * (FLAG_SECURE); iOS shows a notice. Never logged, tracked, cached or persisted.
 */
export function Tier1Screen() {
  useSecureScreen('nexa-kyc', copy.tier1.secureNotice);
  const verification = useVerification();
  const v = verification.data;

  const [idType, setIdType] = useState<IdType>('bvn');
  const [number, setNumber] = useState('');
  const [dob, setDob] = useState('');
  const [errors, setErrors] = useState<{ number?: string; dob?: string }>({});
  const [checking, setChecking] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const clear = useCallback(() => {
    setNumber('');
    setDob('');
    setErrors({});
  }, []);

  // Leaving the screen (another screen pushed on top, or back) clears the fields.
  useFocusEffect(useCallback(() => clear, [clear]));
  // Going to the background (app switcher, another app) clears them too.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') clear();
    });
    return () => sub.remove();
  }, [clear]);

  const label = copy.tier1[idType];

  const submit = async () => {
    const digits = number.replace(/\D/g, '');
    const iso = dobToIso(dob);
    const next: typeof errors = {};
    if (digits.length !== 11) next.number = copy.tier1.numberInvalid(label);
    if (!iso) next.dob = copy.tier1.dobInvalid;
    setErrors(next);
    if (next.number || next.dob) return;

    setChecking(true);
    setOutcome(null);
    // Off the screen before the answer comes back: only the server's masked number from now on.
    clear();
    const result = await sendTier1Request({ idType, number: digits, dateOfBirth: iso! });
    setChecking(false);
    if (result.ok) {
      applyVerification(result.verification);
      setOutcome({
        code: result.verification.tier1.status === 'manual_review' ? 'manual_review' : 'verified',
        message: result.verification.tier1.message,
      });
      return;
    }
    const e = result.error;
    if (isOfflineError(e)) {
      setOutcome({ code: 'offline', message: copy.tier1.offlineBody });
    } else if (e.code === 'VALIDATION_ERROR') {
      setErrors({ number: e.message });
    } else if (RESULT_CODES.has(e.code)) {
      const retryAt =
        typeof e.details?.retryAt === 'string' ? (e.details.retryAt as string) : null;
      setOutcome({ code: e.code as Tier1ResultCode, message: e.message, retryAt });
    } else {
      setOutcome({ code: 'other', message: e.message });
    }
    // Attempts left and history come from the server.
    void verification.refetch();
  };

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="tier1-screen">
      <ItemHeader title={copy.tier1.title} testID="tier1-header" />
      {!v ? (
        verification.isError ? (
          <ErrorState
            variant={isOfflineError(verification.error) ? 'offline' : 'error'}
            message={isOfflineError(verification.error) ? undefined : verification.error.message}
            onRetry={() => void verification.refetch()}
            retrying={verification.isRefetching}
            testID="tier1-error"
          />
        ) : (
          <View className="gap-3 p-4" testID="tier1-loading">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </View>
        )
      ) : (
        <ScrollView contentContainerClassName="gap-4 p-4 pb-10" keyboardShouldPersistTaps="handled">
          {checking ? (
            <Card className="gap-2" testID="tier1-checking">
              <Text className="text-base font-semibold text-text" accessibilityLiveRegion="polite">
                {copy.tier1.checking}
              </Text>
            </Card>
          ) : outcome ? (
            <ResultCard
              outcome={outcome}
              v={v}
              onTryAgain={() => setOutcome(null)}
            />
          ) : (
            <Current v={v} />
          )}

          {!checking && !outcome && v.tier1.status === 'not_started' && !v.tier1.retryAt ? (
            <Form
              idType={idType}
              setIdType={(t) => {
                setIdType(t);
                clear();
              }}
              number={number}
              setNumber={setNumber}
              dob={dob}
              setDob={setDob}
              errors={errors}
              attemptsLeft={v.tier1.attemptsLeft}
              onSubmit={submit}
            />
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

/** The state the server reports when no attempt was just made. */
function Current({ v }: { v: Verification }) {
  const t = v.tier1;
  if (t.status === 'verified') {
    return (
      <Card className="gap-2" testID="tier1-verified">
        <Badge label={copy.tier1Status.verified} variant="success" className="self-start" />
        <Text className="text-sm text-text">{copy.tier1.numberOnFile}</Text>
        <Text className="text-base font-semibold text-text" testID="tier1-masked">
          {t.idType?.toUpperCase()} {t.maskedNumber}
        </Text>
      </Card>
    );
  }
  if (t.status === 'manual_review') {
    return (
      <Card className="gap-2" testID="tier1-review">
        <Text className="text-base font-semibold text-text">{copy.tier1.results.manual_review}</Text>
        {t.message ? <Text className="text-sm text-text">{t.message}</Text> : null}
        {t.reviewEta ? (
          <Text className="text-xs text-text-muted" testID="tier1-review-eta">
            {copy.tier1.reviewEta(t.reviewEta)}
          </Text>
        ) : null}
        <Text className="text-sm text-text-muted" testID="tier1-masked">
          {t.idType?.toUpperCase()} {t.maskedNumber}
        </Text>
      </Card>
    );
  }
  if (t.retryAt) {
    return (
      <Card className="gap-2 border-warning bg-warning-bg" testID="tier1-exceeded">
        <Text className="text-base font-semibold text-text">
          {copy.tier1.results.KYC_ATTEMPTS_EXCEEDED}
        </Text>
        {t.message ? <Text className="text-sm text-text">{t.message}</Text> : null}
        <Text className="text-xs text-text-muted">
          {copy.tier1.retryAt(formatLegalDate(t.retryAt))}
        </Text>
      </Card>
    );
  }
  if (t.status === 'rejected' && t.message) {
    return (
      <Card className="gap-2 border-error" testID="tier1-rejected">
        <Text className="text-base font-semibold text-text">{copy.tier1Status.rejected}</Text>
        <Text className="text-sm text-text">{t.message}</Text>
      </Card>
    );
  }
  return null;
}

function ResultCard({
  outcome,
  v,
  onTryAgain,
}: {
  outcome: Outcome;
  v: Verification;
  onTryAgain: () => void;
}) {
  const { code, message } = outcome;
  const good = code === 'verified';
  const canRetry =
    code !== 'verified' &&
    code !== 'manual_review' &&
    code !== 'KYC_ATTEMPTS_EXCEEDED' &&
    code !== 'KYC_ALREADY_USED' &&
    !outcome.retryAt &&
    v.tier1.status === 'not_started';
  return (
    <Card
      className={good ? 'gap-3 border-success bg-success-bg' : 'gap-3'}
      testID={`tier1-result-${code}`}>
      <Text
        className="text-lg font-semibold text-text"
        accessibilityRole="header"
        accessibilityLiveRegion="polite">
        {copy.tier1.results[code]}
      </Text>
      {good ? (
        <Text className="text-sm text-text">{copy.tier1.verifiedBody(v.tierName)}</Text>
      ) : null}
      {message ? (
        <Text className="text-sm text-text" testID="tier1-result-message">
          {message}
        </Text>
      ) : null}
      {code === 'manual_review' && v.tier1.reviewEta ? (
        <Text className="text-xs text-text-muted" testID="tier1-review-eta">
          {copy.tier1.reviewEta(v.tier1.reviewEta)}
        </Text>
      ) : null}
      {code === 'KYC_VENDOR_DOWN' ? (
        <Text className="text-xs text-text-muted">{copy.tier1.vendorDownNote}</Text>
      ) : null}
      {outcome.retryAt ? (
        <Text className="text-xs text-text-muted" testID="tier1-retry-at">
          {copy.tier1.retryAt(formatLegalDate(outcome.retryAt))}
        </Text>
      ) : null}
      {v.tier1.maskedNumber && (good || code === 'manual_review') ? (
        <Text className="text-base font-semibold text-text" testID="tier1-masked">
          {v.tier1.idType?.toUpperCase()} {v.tier1.maskedNumber}
        </Text>
      ) : null}
      <View className="gap-2">
        {code === 'KYC_NAME_MISMATCH' ? (
          <Button
            label={copy.tier1.updateBank}
            variant="secondary"
            onPress={() => router.push('/seller/bank-account')}
            testID="tier1-update-bank"
          />
        ) : null}
        {code === 'KYC_NAME_MISMATCH' || code === 'KYC_ALREADY_USED' ? (
          <Button
            label={copy.tier1.contactSupport}
            variant="ghost"
            onPress={() => router.push('/seller/payout-help')}
            testID="tier1-contact-support"
          />
        ) : null}
        {canRetry ? (
          <Button label={copy.tier1.tryAgain} onPress={onTryAgain} testID="tier1-try-again" />
        ) : null}
        {good || code === 'manual_review' ? (
          <Button
            label={copy.tier1.backToHub}
            variant="secondary"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace('/seller/verification')
            }
            testID="tier1-back-to-hub"
          />
        ) : null}
      </View>
    </Card>
  );
}

function Form({
  idType,
  setIdType,
  number,
  setNumber,
  dob,
  setDob,
  errors,
  attemptsLeft,
  onSubmit,
}: {
  idType: IdType;
  setIdType: (t: IdType) => void;
  number: string;
  setNumber: (s: string) => void;
  dob: string;
  setDob: (s: string) => void;
  errors: { number?: string; dob?: string };
  attemptsLeft: number;
  onSubmit: () => void;
}) {
  const label = copy.tier1[idType];
  return (
    <View className="gap-4" testID="tier1-form">
      <View className="gap-2">
        <Text className="text-sm font-medium text-text">{copy.tier1.choose}</Text>
        <View className="flex-row gap-2" accessibilityRole="radiogroup">
          {(['bvn', 'nin'] as const).map((t) => (
            <Pressable
              key={t}
              onPress={() => setIdType(t)}
              accessibilityRole="radio"
              accessibilityState={{ selected: idType === t }}
              testID={`tier1-type-${t}`}
              className={
                idType === t
                  ? 'flex-1 items-center rounded-md bg-primary py-3'
                  : 'flex-1 items-center rounded-md border border-border-strong bg-surface py-3'
              }>
              <Text
                className={
                  idType === t
                    ? 'text-base font-semibold text-text-inverse'
                    : 'text-base font-semibold text-text'
                }>
                {copy.tier1[t]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Input
        label={copy.tier1.numberLabel(label)}
        value={number}
        onChangeText={(t) => setNumber(t.replace(/\D/g, '').slice(0, 11))}
        keyboardType="number-pad"
        maxLength={11}
        autoComplete="off"
        autoCorrect={false}
        importantForAutofill="no"
        textContentType="none"
        contextMenuHidden
        error={errors.number}
        helper={copy.tier1.hint[idType]}
        testID="tier1-number"
      />
      <Input
        label={copy.tier1.dobLabel}
        value={dob}
        onChangeText={(t) => setDob(formatDobInput(t))}
        keyboardType="number-pad"
        maxLength={10}
        placeholder={copy.tier1.dobHelper}
        autoComplete="off"
        importantForAutofill="no"
        error={errors.dob}
        testID="tier1-dob"
      />
      <Text className="text-xs text-text-muted" testID="tier1-consent">
        {copy.tier1.consent(label)}
      </Text>
      <Text className="text-xs text-text-muted">{copy.tier1.privacy}</Text>
      <Text className="text-xs text-text-muted" testID="tier1-attempts">
        {copy.tier1.attemptsLeft(attemptsLeft)}
      </Text>
      <Button label={copy.tier1.submit} onPress={onSubmit} testID="tier1-submit" />
    </View>
  );
}
