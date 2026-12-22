import type { SellerServiceOrder, ServiceDeclineRequest } from '@nexa/api-contract';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, Input, Text } from '@/components';
import { whenWords } from '@/features/disputes/dispute-ui';
import { errorMessage } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';

import { ConfirmSheet } from './ConfirmSheet';
import { copy } from './copy';
import { useSellerServiceAction, type SellerAction } from './use-services';

type Reason = ServiceDeclineRequest['reason'];
const REASONS = Object.keys(copy.decline.reasons) as Reason[];
const NOTE_MAX = 280;

/**
 * The two ways a seller gives an order back, when the server allows them (R9-D5, D9): decline
 * within 24 hours of payment, or cancel when the brief never came. Both refund the buyer in full.
 */
export function GiveBack({ sale }: { sale: SellerServiceOrder }) {
  const { can, declineClosesAt } = sale.service;
  const action = useSellerServiceAction(sale.id);
  const [open, setOpen] = useState<'decline' | 'noBrief' | null>(null);
  const [reason, setReason] = useState<Reason | null>(null);
  const [note, setNote] = useState('');
  const error = action.error ? errorMessage(action.error) : null;
  const close = () => setOpen(null);

  function run(input: SellerAction, done: string) {
    action.mutate(input, {
      onSuccess: () => {
        close();
        haptics.success();
        toast.show(done, 'success');
      },
      onError: () => haptics.error(),
    });
  }

  function show(which: 'decline' | 'noBrief') {
    action.reset();
    setOpen(which);
  }

  return (
    <>
      {can.decline ? (
        <View className="gap-1">
          <Button
            label={copy.decline.open}
            variant="ghost"
            onPress={() => show('decline')}
            fullWidth
            testID="service-sale-decline"
          />
          {declineClosesAt ? (
            <Text className="text-center text-body-sm text-text-muted">
              {copy.decline.until(whenWords(declineClosesAt))}
            </Text>
          ) : null}
        </View>
      ) : null}
      {can.cancelNoBrief ? (
        <Button
          label={copy.noBrief.open}
          variant="secondary"
          onPress={() => show('noBrief')}
          fullWidth
          testID="service-sale-no-brief"
        />
      ) : null}

      <ConfirmSheet
        visible={open === 'decline'}
        onClose={close}
        title={copy.decline.title}
        body={copy.decline.body}
        yes={copy.decline.yes}
        no={copy.approve.no}
        onYes={() =>
          reason
            ? run(
                { type: 'decline', body: { reason, note: note.trim() || undefined } },
                copy.decline.done,
              )
            : undefined
        }
        disabled={!reason}
        pending={action.isPending}
        error={error}
        testID="service-decline">
        <View className="gap-2">
          <Text className="font-display text-label uppercase text-text-muted">
            {copy.decline.reason}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {REASONS.map((r) => (
              <Chip
                key={r}
                label={copy.decline.reasons[r]}
                selected={reason === r}
                onPress={() => setReason(r)}
                testID={`service-decline-${r}`}
              />
            ))}
          </View>
        </View>
        <Input
          label={copy.decline.note}
          value={note}
          onChangeText={setNote}
          maxLength={NOTE_MAX}
          multiline
          testID="service-decline-note"
        />
      </ConfirmSheet>
      <ConfirmSheet
        visible={open === 'noBrief'}
        onClose={close}
        title={copy.noBrief.title}
        body={copy.noBrief.body}
        yes={copy.noBrief.yes}
        no={copy.noBrief.no}
        onYes={() => run({ type: 'cancelNoBrief' }, copy.noBrief.done)}
        pending={action.isPending}
        error={error}
        testID="service-no-brief"
      />
    </>
  );
}
