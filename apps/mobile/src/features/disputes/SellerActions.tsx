import Ionicons from '@expo/vector-icons/Ionicons';
import {
  DECLINE_REASON_MIN,
  DISPUTE_NOTE_MAX,
  RefundErrorCode,
  type Dispute,
} from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Input, Sheet, Text } from '@/components';
import { api } from '@/lib/api/client';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { EvidencePicker } from './EvidencePicker';
import { applyDispute } from './use-disputes';
import { useEvidence } from './use-evidence';

/**
 * The seller's part of a case: the server-reported usage and earnings effect, the bank
 * dispute notice, and Approve / Decline while the server allows it (`canRespond`).
 */
export function SellerActions({ dispute: d }: { dispute: Dispute }) {
  const { colors } = useTheme();
  const [approving, setApproving] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const evidence = useEvidence();

  const respond = useMutation({
    mutationFn: (decision: 'approve' | 'decline') =>
      api.respondToDispute(
        d.id,
        decision === 'approve'
          ? { decision }
          : { decision, reason: reason.trim(), evidenceIds: evidence.ids },
      ),
    onSuccess: (next) => {
      applyDispute(next);
      setApproving(false);
      setDeclining(false);
      setReason('');
      evidence.clear();
    },
    onError: (error) => {
      // The deadline passed while the screen was open: the case went to Nexa.
      if (errorCode(error) === RefundErrorCode.RESPONSE_DEADLINE_PASSED) {
        setApproving(false);
        setDeclining(false);
        void queryClient.invalidateQueries({ queryKey: queryKeys.dispute(d.id) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.disputes });
      }
    },
  });
  const deadlinePassed = errorCode(respond.error) === RefundErrorCode.RESPONSE_DEADLINE_PASSED;
  const respondError = respond.error
    ? isOfflineError(respond.error)
      ? copy.common.offline
      : errorMessage(respond.error)
    : null;

  return (
    <View className="gap-4" testID="seller-actions">
      {d.kind === 'chargeback' ? (
        <Card className="flex-row items-start gap-3 bg-error-bg" testID="seller-chargeback">
          <Ionicons name="business-outline" size={20} color={colors.error} />
          <View className="flex-1 gap-1">
            <Text className="text-base font-display text-text">{copy.seller.chargeback}</Text>
            <Text className="text-sm text-text">{copy.seller.chargebackBody}</Text>
          </View>
        </Card>
      ) : null}

      {d.buyerFirstName ? (
        <Text
          className="font-display text-overline uppercase text-text-muted"
          testID="seller-buyer">
          {copy.seller.from(d.buyerFirstName)}
        </Text>
      ) : null}

      {d.usage ? (
        <Card className="gap-1" testID="seller-usage">
          <Text className="text-xs font-display uppercase text-text-muted">
            {copy.seller.usage}
          </Text>
          <Text className="text-sm text-text">{d.usage.summary}</Text>
        </Card>
      ) : null}

      {d.earningsEffect ? (
        <Card className="gap-1" testID="seller-earnings-effect">
          <Text className="text-xs font-display uppercase text-text-muted">
            {copy.seller.earnings}
          </Text>
          <Text className="text-sm text-text">{d.earningsEffect.message}</Text>
        </Card>
      ) : null}

      {d.status === 'seller_declined' ? (
        <Text className="text-sm text-text" testID="seller-after-decline">
          {copy.seller.afterDecline}
        </Text>
      ) : null}

      {deadlinePassed ? (
        <Text className="text-sm text-error" testID="seller-deadline-passed">
          {respondError ?? copy.seller.deadlinePassed}
        </Text>
      ) : null}

      {d.canRespond ? (
        <View className="gap-2">
          <Button
            label={copy.seller.approve}
            onPress={() => setApproving(true)}
            testID="seller-approve"
          />
          <Button
            label={copy.seller.decline}
            variant="secondary"
            onPress={() => setDeclining(true)}
            testID="seller-decline"
          />
        </View>
      ) : null}

      <Sheet
        visible={approving}
        onClose={() => setApproving(false)}
        title={copy.seller.approveTitle}
        testID="seller-approve-sheet">
        <View className="gap-3 pb-2">
          <Text className="text-sm text-text">
            {d.orderType === 'service' ? copy.service.approveBody : copy.seller.approveBody}
          </Text>
          {d.earningsEffect ? (
            <Text className="text-sm font-display text-text" testID="seller-approve-effect">
              {d.earningsEffect.message}
            </Text>
          ) : null}
          {respondError && !deadlinePassed ? (
            <Text className="text-sm text-error" testID="seller-respond-error">
              {respondError}
            </Text>
          ) : null}
          <Button
            label={copy.seller.approveYes}
            onPress={() => respond.mutate('approve')}
            loading={respond.isPending}
            testID="seller-approve-confirm"
          />
          <Button
            label={copy.seller.approveNo}
            variant="ghost"
            onPress={() => setApproving(false)}
          />
        </View>
      </Sheet>

      <Sheet
        visible={declining}
        onClose={() => setDeclining(false)}
        title={copy.seller.declineTitle}
        testID="seller-decline-sheet">
        <View className="gap-3 pb-2">
          <Input
            label={copy.seller.declineLabel}
            helper={copy.seller.declineHelp(DECLINE_REASON_MIN)}
            placeholder={
              d.orderType === 'service'
                ? copy.service.declinePlaceholder
                : copy.seller.declinePlaceholder
            }
            value={reason}
            onChangeText={setReason}
            maxLength={DISPUTE_NOTE_MAX}
            multiline
            testID="seller-decline-reason"
          />
          <EvidencePicker evidence={evidence} testID="seller-evidence" />
          <Text className="text-xs text-text-muted">{copy.seller.afterDecline}</Text>
          {respondError && !deadlinePassed ? (
            <Text className="text-sm text-error" testID="seller-decline-error">
              {respondError}
            </Text>
          ) : null}
          <Button
            label={copy.seller.declineSend}
            onPress={() => respond.mutate('decline')}
            disabled={reason.trim().length < DECLINE_REASON_MIN || evidence.busy}
            loading={respond.isPending}
            testID="seller-decline-confirm"
          />
        </View>
      </Sheet>
    </View>
  );
}
