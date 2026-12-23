import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ACCOUNT_NUMBER_LENGTH,
  EarningsErrorCode,
  type AccountResolution,
  type Bank,
  type OtpChallenge,
  type PayoutAccount,
} from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { RuleNote } from '@/features/guidance/RuleNote';
import { Button, Card, ErrorState, Input, Screen, Skeleton, Text } from '@/components';
import { useSecureScreen } from '@/features/library/use-secure-screen';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { StepUpOtp } from '@/features/auth/StepUpOtp';
import { ItemHeader } from '@/features/library/ItemHeader';
import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { errorCode, errorMessage } from '@/lib/api/error-message';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { longDate } from './earnings-ui';
import { PayoutGuardCard } from './PayoutGuardCard';
import { useBanks, usePayoutAccount, usePayoutGuard } from './use-earnings';

type Step = 'view' | 'bank' | 'number' | 'confirm' | 'otp' | 'saved';

/**
 * /seller/bank-account — add or change the payout account. A security action:
 * bank → 10-digit number → the server resolves the name → "Is this your account?" (the only
 * place the full number is shown) → OTP step-up → saved. The account number lives only in
 * this screen's memory; it is never stored or logged, and everywhere else it is masked.
 */
export function BankAccountScreen() {
  // The full account number shows here (S-07).
  useSecureScreen('nexa-bank', copy.bank.secureNotice);
  const { colors } = useTheme();
  const account = usePayoutAccount();
  // R7: an under-18 seller sees what payouts need instead of a form the server would refuse.
  const { guard, waiting } = usePayoutGuard();
  const [step, setStep] = useState<Step>('view');
  const [bank, setBank] = useState<Bank | null>(null);
  const [number, setNumber] = useState('');
  const [resolution, setResolution] = useState<AccountResolution | null>(null);
  const [acceptWarning, setAcceptWarning] = useState(false);
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [saved, setSaved] = useState<PayoutAccount | null>(null);
  const changing = !!account.data;

  const resolve = useMutation({
    mutationFn: () => api.resolvePayoutAccount({ bankCode: bank!.code, accountNumber: number }),
    onSuccess: (r) => {
      setResolution(r);
      setAcceptWarning(false);
      setStep('confirm');
    },
  });

  /** Try to save; the server asks for a step-up the first time (STEP_UP_REQUIRED). */
  const save = useMutation({
    mutationFn: (stepUpToken?: string) =>
      api.putPayoutAccount(
        { resolveId: resolution!.resolveId, acceptNameWarning: acceptWarning || undefined },
        stepUpToken,
      ),
    onSuccess: (a) => {
      setSaved(a);
      setNumber('');
      setStep('saved');
      queryClient.setQueryData(queryKeys.payoutAccount, a);
      void queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
    },
    onError: async (error) => {
      if (errorCode(error) === EarningsErrorCode.STEP_UP_REQUIRED) {
        try {
          setChallenge(await api.requestStepUpOtp('sms'));
          setStep('otp');
        } catch {
          // shown below
        }
      }
    },
  });

  function restart() {
    setBank(null);
    setNumber('');
    setResolution(null);
    setChallenge(null);
    resolve.reset();
    save.reset();
    setStep('bank');
  }

  let body;
  if (step === 'view') {
    body =
      account.isPending || waiting ? (
        <View className="px-5 py-4" testID="bank-loading">
          <Skeleton className="h-24 w-full" />
        </View>
      ) : account.isError ? (
        <ErrorState
          error={account.error}
          onRetry={() => void account.refetch()}
          testID="bank-error"
        />
      ) : guard ? (
        <View className="gap-4 px-5 py-4">
          <PayoutGuardCard guard={guard} testID="bank-payout-guard" />
          {account.data ? <CurrentAccount account={account.data} /> : null}
        </View>
      ) : (
        <View className="gap-4 px-5 py-4">
          {account.data ? (
            <CurrentAccount account={account.data} />
          ) : (
            <Card className="gap-1" testID="bank-none">
              <Text className="text-base font-display text-text">{copy.bank.none}</Text>
              <Text className="text-sm text-text-muted">{copy.bank.noneBody}</Text>
            </Card>
          )}
          <Button
            label={account.data ? copy.bank.change : copy.bank.add}
            onPress={restart}
            testID="bank-start"
          />
          {account.data ? <RuleNote id="payout_pause" /> : null}
        </View>
      );
  } else if (step === 'bank') {
    body = (
      <BankPicker
        onPick={(b) => {
          setBank(b);
          setStep('number');
        }}
      />
    );
  } else if (step === 'number') {
    const digitsOnly = /^\d*$/.test(number);
    const left = ACCOUNT_NUMBER_LENGTH - number.length;
    const ready = digitsOnly && left === 0;
    body = (
      <View className="gap-4 px-5 py-4">
        <Pressable
          onPress={() => setStep('bank')}
          accessibilityRole="button"
          accessibilityLabel={`${bank!.name}. ${copy.bank.chooseBank}`}
          testID="bank-selected">
          <Card>
            <Text className="text-sm font-display text-text">{bank!.name}</Text>
          </Card>
        </Pressable>
        <Input
          label={copy.bank.number}
          value={number}
          onChangeText={(v) => {
            setNumber(v.replace(/\s/g, '').slice(0, ACCOUNT_NUMBER_LENGTH + 1));
            resolve.reset();
          }}
          keyboardType="number-pad"
          maxLength={ACCOUNT_NUMBER_LENGTH + 1}
          autoFocus
          helper={
            !number
              ? copy.bank.numberHelp
              : !digitsOnly
                ? undefined
                : left > 0
                  ? copy.bank.numberTooShort(left)
                  : undefined
          }
          error={
            !digitsOnly
              ? copy.bank.numberDigitsOnly
              : left < 0
                ? copy.bank.numberHelp
                : resolve.isError
                  ? errorMessage(resolve.error)
                  : undefined
          }
          testID="bank-number"
        />
        {resolve.isPending ? (
          <View className="flex-row items-center gap-2" testID="bank-resolving">
            <ActivityIndicator />
            <Text className="text-sm text-text-muted">{copy.bank.lookingUp}</Text>
          </View>
        ) : null}
        <Button
          label={copy.bank.lookUp}
          disabled={!ready || resolve.isPending}
          loading={resolve.isPending}
          onPress={() => resolve.mutate()}
          testID="bank-lookup"
        />
      </View>
    );
  } else if (step === 'confirm' && resolution) {
    const blocked = resolution.nameCheck === 'blocked';
    const checkColor = colors.text;
    const warning = resolution.nameCheck === 'warning';
    body = (
      <View className="gap-4 px-5 py-4" testID="bank-confirm">
        <Text accessibilityRole="header" className="text-xl font-display text-text">
          {copy.bank.confirmTitle}
        </Text>
        <Card className="gap-1">
          <Text className="text-lg font-display text-text" testID="bank-confirm-name">
            {resolution.accountName}
          </Text>
          <Text className="text-sm text-text-muted">{resolution.bankName}</Text>
          {/* The only place the full number is shown: so the seller can check it. */}
          <Text className="text-base tracking-widest text-text" testID="bank-confirm-number">
            {number}
          </Text>
        </Card>
        {resolution.message ? (
          <InlineNotice
            tone={blocked ? 'error' : 'warning'}
            message={resolution.message}
            testID="bank-confirm-check"
          />
        ) : null}
        {warning ? (
          <Pressable
            onPress={() => setAcceptWarning((v) => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: acceptWarning }}
            accessibilityLabel={copy.bank.warningAccept}
            testID="bank-confirm-accept"
            className="flex-row items-center gap-2">
            <Ionicons
              name={acceptWarning ? 'checkbox' : 'square-outline'}
              size={22}
              color={checkColor}
            />
            <Text className="flex-1 text-sm text-text">{copy.bank.warningAccept}</Text>
          </Pressable>
        ) : null}
        {save.isError && errorCode(save.error) !== EarningsErrorCode.STEP_UP_REQUIRED ? (
          <InlineNotice tone="error" message={errorMessage(save.error)} testID="bank-save-error" />
        ) : null}
        {blocked ? (
          <Text className="text-sm text-error" testID="bank-confirm-blocked">
            {copy.bank.blocked}
          </Text>
        ) : (
          <Button
            label={copy.bank.confirmYes}
            disabled={(warning && !acceptWarning) || save.isPending}
            loading={save.isPending}
            onPress={() => save.mutate(undefined)}
            testID="bank-confirm-yes"
          />
        )}
        <Button label={copy.bank.confirmNo} variant="ghost" onPress={() => setStep('number')} />
        <Text className="text-xs text-text-muted">{copy.bank.confirmBody}</Text>
      </View>
    );
  } else if (step === 'otp' && challenge) {
    body = (
      <StepUpOtp
        key={challenge.challengeId}
        challenge={challenge}
        onResent={setChallenge}
        working={save.isPending}
        actionError={save.isError ? save.error : null}
        onVerified={(token) => save.mutate(token)}
        copy={{
          title: copy.bank.otpTitle,
          body: copy.bank.otpBody,
          checking: copy.bank.otpChecking,
          resend: copy.bank.otpResend,
          resendIn: copy.bank.otpResendIn,
          working: copy.bank.saving,
          offline: copy.common.offline,
        }}
        testID="bank-otp"
        workingTestID="bank-saving"
      />
    );
  } else if (step === 'saved' && saved) {
    body = (
      <View className="gap-4 px-5 py-4" testID="bank-saved">
        <Text accessibilityRole="header" className="text-xl font-display text-text">
          {copy.bank.savedTitle}
        </Text>
        <CurrentAccount account={saved} />
        <Text className="text-sm text-text-muted">{copy.bank.savedBody}</Text>
        <Button
          label={copy.bank.done}
          onPress={() => (router.canGoBack() ? router.back() : setStep('view'))}
          testID="bank-done"
        />
      </View>
    );
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="bank-screen">
      <ItemHeader
        title={
          step === 'view' || step === 'saved'
            ? copy.bank.title
            : changing
              ? copy.bank.change
              : copy.bank.add
        }
        testID="bank-header"
      />
      <View className="flex-1">{body}</View>
    </Screen>
  );
}

/** The saved account, masked (•••• 1234). */
function CurrentAccount({ account }: { account: PayoutAccount }) {
  return (
    <Card className="gap-1" testID="bank-current">
      <Text className="text-xs text-text-muted">{copy.bank.current}</Text>
      <Text className="text-base font-display text-text">{account.accountName}</Text>
      <Text className="text-sm text-text" testID="bank-current-number">
        {account.bankName} {account.accountNumberMasked}
      </Text>
      {account.payoutsHeldUntil ? (
        <Text className="pt-2 text-sm text-warning" testID="bank-current-hold">
          {copy.bank.heldUntil(longDate(account.payoutsHeldUntil))}
        </Text>
      ) : null}
    </Card>
  );
}

function BankPicker({ onPick }: { onPick: (bank: Bank) => void }) {
  const { colors } = useTheme();
  const banks = useBanks();
  const [q, setQ] = useState('');
  const shown = useMemo(
    () =>
      (banks.data?.data ?? []).filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase())),
    [banks.data, q],
  );
  return (
    <View className="flex-1 gap-3 px-5 pt-4">
      <Text accessibilityRole="header" className="text-lg font-display text-text">
        {copy.bank.chooseBank}
      </Text>
      <Input
        label={copy.bank.searchBanks}
        value={q}
        onChangeText={setQ}
        autoCorrect={false}
        testID="bank-search"
      />
      {banks.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : banks.isError ? (
        <ErrorState
          error={banks.error}
          onRetry={() => void banks.refetch()}
          testID="bank-list-error"
        />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" testID="bank-list">
          {shown.length ? (
            shown.map((b) => (
              <Pressable
                key={b.code}
                onPress={() => onPick(b)}
                accessibilityRole="button"
                accessibilityLabel={b.name}
                testID={`bank-option-${b.code}`}
                className="flex-row items-center justify-between border-b border-border py-3">
                <Text className="text-sm text-text">{b.name}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </Pressable>
            ))
          ) : (
            <Text className="py-4 text-sm text-text-muted">{copy.bank.noBanks}</Text>
          )}
        </ScrollView>
      )}
    </View>
  );
}
