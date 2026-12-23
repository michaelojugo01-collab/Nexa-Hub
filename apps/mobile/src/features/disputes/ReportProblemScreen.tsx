import {
  isApiError,
  REFUND_DETAILS_MAX,
  RefundErrorCode,
  type RefundEligibility,
  type RefundReason,
} from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { useRule } from '@/features/guidance/use-explainers';
import {
  Button,
  Card,
  ErrorState,
  Input,
  Screen,
  SelectionMark,
  Skeleton,
  Text,
} from '@/components';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { orderLine } from '@/features/checkout/order-ui';
import { useOrder } from '@/features/checkout/use-orders';
import { ItemHeader } from '@/features/library/ItemHeader';
import { ReportSheet } from '@/features/library/ReportSheet';
import { track, type ReportEntry } from '@/lib/analytics';
import { api } from '@/lib/api/client';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';

import { copy } from './copy';
import { dayWords, whenWords } from './dispute-ui';
import { EvidencePicker } from './EvidencePicker';
import { applyDispute, useRefundEligibility } from './use-disputes';
import { useEvidence } from './use-evidence';

const REASONS: RefundReason[] = [
  'cant_open',
  'not_as_described',
  'no_access',
  'charged_twice',
  'other',
];

/** Refusals the server can answer a refund request with: shown like an eligibility "no". */
const REFUSALS: string[] = [
  RefundErrorCode.REFUND_WINDOW_CLOSED,
  RefundErrorCode.CONTENT_SUBSTANTIALLY_USED,
  RefundErrorCode.REFUND_ALREADY_REQUESTED,
  RefundErrorCode.REFUND_NOT_ALLOWED,
  RefundErrorCode.ORDER_NOT_ELIGIBLE,
  // R9 service orders
  'NOT_DELIVERED',
  'DISPUTE_WINDOW_CLOSED',
  'ALREADY_RELEASED',
];

/** `?from=library` when opened from the Library item's ⋯ menu (Phase 5 shortcut). */
export function reportEntry(from: string | undefined): ReportEntry {
  if (from === 'library') return 'library_menu';
  return from ? 'other' : 'order';
}

/**
 * /orders/[id]/report — Report a problem in three taps: Report (the order's button) → a
 * reason → Send. Details and photos are optional on the same screen. The server says whether
 * a refund can be asked for (and why not); the app never works that out.
 */
export function ReportProblemScreen() {
  const sellerAnswer = useRule('seller_answer');
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const entry = reportEntry(from);
  const order = useOrder(id);
  useEffect(() => {
    if (id) track('report_problem_started', { orderId: id, entry });
  }, [id, entry]);
  const [reason, setReason] = useState<RefundReason | null>(null);
  const [details, setDetails] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const evidence = useEvidence();
  const base = useRefundEligibility(id, null);
  const forReason = useRefundEligibility(id, reason);
  const key = useRef(newIdempotencyKey('rfd'));

  const send = useMutation({
    mutationFn: () =>
      api.createRefundRequest(
        id,
        { reason: reason!, details: details.trim() || undefined, evidenceIds: evidence.ids },
        key.current,
      ),
    onSuccess: (d) => {
      track('report_problem_sent', { orderId: id, entry });
      applyDispute(d);
      evidence.clear();
    },
  });

  const header = <ItemHeader title={copy.report.title} testID="report-problem-header" />;

  if (!order.data || !base.data) {
    const failed = order.error ?? base.error;
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="report-problem">
        {header}
        {(order.isPending || base.isPending) && !failed ? (
          <View className="gap-3 px-5 py-4" testID="report-problem-loading">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-40 w-full" />
          </View>
        ) : (
          <ErrorState
            error={failed}
            message={isOfflineError(failed) ? undefined : errorMessage(failed)}
            onRetry={() => {
              void order.refetch();
              void base.refetch();
            }}
            testID="report-problem-error"
          />
        )}
      </Screen>
    );
  }

  const o = order.data;
  const service = o.type === 'service';
  const reportProductId = orderLine(o).productId;
  const reportSheet =
    o.entitlementId && reportProductId ? (
      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        productId={reportProductId}
        entitlementId={o.entitlementId}
        testID="report-problem-content-sheet"
      />
    ) : null;

  if (send.data) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="report-problem">
        {header}
        <View className="gap-4 px-5 py-4" testID="report-problem-sent">
          <Text className="text-xl font-display text-text">{copy.report.sentTitle}</Text>
          <Text className="text-base text-text">
            {[sellerAnswer, copy.report.sentBody].filter(Boolean).join(' ')}
          </Text>
          <Button
            label={copy.report.seeRequest}
            onPress={() =>
              router.replace({ pathname: '/disputes/[id]', params: { id: send.data.id } })
            }
            testID="report-problem-see"
          />
        </View>
      </Screen>
    );
  }

  // The server said no before anything was picked: explain, and offer the other ways.
  if (!base.data.allowed) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} scroll testID="report-problem">
        {header}
        <View className="gap-4 px-5 py-4">
          <NotEligible
            answer={base.data}
            onReportContent={o.entitlementId ? () => setReportOpen(true) : undefined}
          />
        </View>
        {reportSheet}
      </Screen>
    );
  }

  const sendError = send.error;
  const refused =
    sendError && REFUSALS.includes(errorCode(sendError) ?? '')
      ? ({
          allowed: false,
          code: errorCode(sendError),
          message: errorMessage(sendError),
          deadline: base.data.deadline,
          orderedAt: base.data.orderedAt,
          disputeId: isApiError(sendError) ? (sendError.details?.disputeId ?? null) : null,
        } satisfies RefundEligibility)
      : null;
  const answer = refused ?? (reason ? forReason.data : undefined);
  const checking = reason !== null && forReason.isFetching && !refused;
  const notAllowed = answer && !answer.allowed ? answer : null;
  const canSend = reason !== null && answer?.allowed === true && !checking && !evidence.busy;
  const tryFirst = reason ? copy.report.tryFirst[reason] : undefined;

  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      scroll
      footer={
        !notAllowed ? (
          <Button
            label={send.isPending ? copy.report.sending : copy.report.send}
            onPress={() => send.mutate()}
            disabled={!canSend}
            loading={send.isPending}
            fullWidth
            testID="report-problem-send"
          />
        ) : undefined
      }
      testID="report-problem">
      {header}
      <View className="gap-4 px-5 py-4">
        <Card className="gap-1">
          <Text className="text-base font-display text-text">{orderLine(o).title}</Text>
          <Text className="text-sm text-text-muted">{orderLine(o).storeName}</Text>
          {base.data.deadline ? (
            <Text className="text-xs text-text-muted" testID="report-problem-deadline">
              {service
                ? copy.report.serviceWindow(whenWords(base.data.deadline))
                : copy.report.windowNote(dayWords(base.data.deadline))}
            </Text>
          ) : null}
          {base.data.note ? (
            <Text className="text-body-sm text-text" testID="report-problem-note">
              {base.data.note}
            </Text>
          ) : null}
        </Card>

        <Text
          accessibilityRole="header"
          className="pt-2 font-display text-overline uppercase text-text-muted">
          {copy.report.question}
        </Text>
        <View className="gap-2" accessibilityRole="radiogroup">
          {(base.data.reasons ?? REASONS).map((r) => (
            <ReasonOption
              key={r}
              label={copy.reasons[r]}
              selected={reason === r}
              onPress={() => {
                setReason(r);
                send.reset();
              }}
              testID={`report-reason-${r}`}
            />
          ))}
        </View>

        {checking ? (
          <Text className="text-sm text-text-muted" testID="report-problem-checking">
            {copy.report.checking}
          </Text>
        ) : null}

        {notAllowed ? (
          <NotEligible
            answer={notAllowed}
            onReportContent={o.entitlementId ? () => setReportOpen(true) : undefined}
          />
        ) : reason ? (
          <>
            {tryFirst ? (
              <Card className="gap-2" testID="report-problem-try-first">
                <Text className="text-sm font-display text-text">{copy.report.tryFirstTitle}</Text>
                {tryFirst.map((tip) => (
                  <Text key={tip} className="text-sm text-text">
                    • {tip}
                  </Text>
                ))}
                <Text className="text-xs text-text-muted">{copy.report.tryFirstNote}</Text>
                {o.entitlementId ? (
                  <Button
                    label={copy.report.openLibrary}
                    variant="ghost"
                    size="sm"
                    onPress={() => router.push(`/library/${o.entitlementId}`)}
                    testID="report-problem-open-library"
                  />
                ) : null}
              </Card>
            ) : null}
            <Input
              label={copy.report.detailsLabel}
              placeholder={
                service ? copy.report.servicePlaceholder : copy.report.detailsPlaceholder
              }
              value={details}
              onChangeText={setDetails}
              maxLength={REFUND_DETAILS_MAX}
              multiline
              testID="report-problem-details"
            />
            <EvidencePicker
              evidence={evidence}
              label={copy.report.photos}
              testID="report-evidence"
            />
            {sendError && !refused ? (
              <Text className="text-sm text-error" testID="report-problem-send-error">
                {isOfflineError(sendError) ? copy.common.offline : errorMessage(sendError)}
              </Text>
            ) : null}
            {evidence.busy ? (
              <Text className="text-xs text-text-muted">{copy.evidence.waitForUploads}</Text>
            ) : null}
          </>
        ) : null}
      </View>
      {reportSheet}
    </Screen>
  );
}

function ReasonOption({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      testID={testID}
      className={
        selected
          ? 'min-h-12 flex-row items-center gap-3 rounded-md border border-primary bg-surface-muted p-4'
          : 'min-h-12 flex-row items-center gap-3 rounded-md border border-border bg-surface p-4'
      }>
      <SelectionMark kind="radio" selected={selected} />
      <Text className="flex-1 text-body text-text">{label}</Text>
    </Pressable>
  );
}

/** The server's "no", in its words, plus the ways that are still open. Never sends. */
function NotEligible({
  answer,
  onReportContent,
}: {
  answer: RefundEligibility;
  onReportContent?: () => void;
}) {
  return (
    <Card className="gap-3" testID="report-problem-not-eligible">
      <Text className="text-base font-display text-text">{copy.report.notEligibleTitle}</Text>
      <Text
        className="text-sm text-text"
        testID={`report-problem-not-eligible-${(answer.code ?? 'unknown').toLowerCase()}`}>
        {answer.message}
      </Text>
      {answer.code === RefundErrorCode.REFUND_ALREADY_REQUESTED && answer.disputeId ? (
        <Button
          label={copy.report.alreadyAction}
          onPress={() =>
            router.replace({ pathname: '/disputes/[id]', params: { id: answer.disputeId! } })
          }
          testID="report-problem-see-existing"
        />
      ) : null}
      {onReportContent ? (
        <Button
          label={copy.report.reportContent}
          variant="secondary"
          onPress={onReportContent}
          testID="report-problem-report-content"
        />
      ) : null}
      <Button
        label={copy.report.getHelp}
        variant="ghost"
        onPress={() => router.push('/orders/help')}
        testID="report-problem-help"
      />
    </Card>
  );
}
