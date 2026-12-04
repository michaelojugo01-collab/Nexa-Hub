import { zodResolver } from '@hookform/resolvers/zod';
import {
  ADMIN_REASON_MAX,
  ADMIN_REASON_MIN,
  type Adjustment,
  type AdjustmentsQuery,
  type AdjustmentStatus,
  type LedgerAccountKey,
} from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 25;
const STATUS_LABEL: Record<AdjustmentStatus, string> = {
  pending: 'Waiting for approval',
  approved: 'Approved',
  rejected: 'Rejected',
  expired: 'Expired',
};
const STATUS_VARIANT: Record<AdjustmentStatus, 'warning' | 'success' | 'error' | 'outline'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'error',
  expired: 'outline',
};

/** The accounts the server lets an admin adjust (it checks again). */
const ADJUSTABLE: { key: LedgerAccountKey; label: string }[] = [
  { key: 'seller_available', label: 'Seller available (a seller)' },
  { key: 'marketing_budget', label: 'Marketing budget' },
  { key: 'platform_revenue', label: 'Platform revenue' },
  { key: 'payments_clearing', label: 'Payments clearing' },
  { key: 'processor_fees', label: 'Processor fees' },
  { key: 'refunds', label: 'Refunds' },
];
const accountLabel = (k: LedgerAccountKey) => ADJUSTABLE.find((a) => a.key === k)?.label ?? k;

function AdjustmentBadge({ status, testId }: { status: AdjustmentStatus; testId?: string }) {
  return (
    <Badge variant={STATUS_VARIANT[status]} data-testid={testId}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

/**
 * The amount as typed (naira, up to 2 decimals) → whole kobo, by moving the decimal point in
 * the text. Not arithmetic on money: the server checks and posts the amount.
 */
export function nairaTextToKobo(text: string): number | null {
  const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(text.replace(/[,\s₦]/g, ''));
  if (!m) return null;
  return Number(`${m[1]}${(m[2] ?? '').padEnd(2, '0')}`);
}

const h = createColumnHelper<typeof tableKitFeatures, Adjustment>();
const columns = [
  h.accessor((a) => a.amount.amountKobo, {
    id: 'amount',
    header: 'Amount',
    enableHiding: false,
    cell: ({ getValue }) => <span className="tabular-nums">{formatKobo(getValue())}</span>,
  }),
  h.accessor((a) => `${accountLabel(a.debit.account)} → ${accountLabel(a.credit.account)}`, {
    id: 'accounts',
    header: 'From → to',
  }),
  h.accessor((a) => a.seller?.name ?? '—', { id: 'seller', header: 'Seller' }),
  h.accessor('status', {
    header: 'Status',
    cell: ({ getValue }) => <AdjustmentBadge status={getValue()} />,
  }),
  h.accessor((a) => a.proposedBy.name, { id: 'proposedBy', header: 'Proposed by' }),
  h.accessor('proposedAt', {
    header: 'Proposed',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
  h.accessor('expiresAt', {
    header: 'Expires',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];

/** F12 Part C: corrections to the ledger, proposed by one admin and approved by another. */
export function AdjustmentsPage() {
  const url = useUrlState(['status'] as const);
  const navigate = useNavigate();
  const me = useMe().data;
  const [proposing, setProposing] = useState(false);
  const query: AdjustmentsQuery = {
    status: (url.values.status || 'pending') as AdjustmentStatus,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.adjustments(query),
    queryFn: ({ signal }) => adminApi.listAdjustments(query, { signal }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader
        title="Adjustments"
        description="A correction moves money between two ledger accounts. One admin proposes, a different one approves; nothing posts before that. Proposals expire after 7 days."
        actions={
          hasPermission(me, 'adjustments.propose') ? (
            <Button onClick={() => setProposing(true)} data-testid="adjustments-propose">
              <Plus aria-hidden className="h-4 w-4" /> Propose an adjustment
            </Button>
          ) : null
        }
      />
      <DataTable
        testId="adjustments-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(a) => a.id}
        isLoading={list.isLoading}
        isFetching={list.isFetching && !list.isLoading}
        error={list.error}
        onRetry={() => void list.refetch()}
        total={list.data?.total}
        pageNumber={url.pageNumber}
        pageSize={PAGE_SIZE}
        hasNext={!!list.data?.nextCursor}
        onNext={() => list.data?.nextCursor && url.nextPage(list.data.nextCursor)}
        onPrev={url.prevPage}
        hiddenColumns={url.hiddenColumns}
        onHiddenColumnsChange={url.setHiddenColumns}
        filtered={false}
        emptyTitle={
          query.status === 'pending' ? 'Nothing waiting for approval' : 'No adjustments here'
        }
        onClearFilters={() => url.update({ status: null })}
        onRowClick={(a) => navigate(`/adjustments/${encodeURIComponent(a.id)}`)}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="adjustments-status">Status</Label>
            <Select
              id="adjustments-status"
              value={url.values.status || 'pending'}
              onChange={(e) =>
                url.update({ status: e.target.value === 'pending' ? null : e.target.value })
              }
              data-testid="adjustments-filter-status">
              {Object.entries(STATUS_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      <ProposeDialog
        open={proposing}
        onOpenChange={setProposing}
        onDone={(a) => navigate(`/adjustments/${encodeURIComponent(a.id)}`)}
      />
    </>
  );
}

const proposeSchema = z
  .object({
    debit: z.string().min(1, 'Choose where the money comes from.'),
    credit: z.string().min(1, 'Choose where the money goes.'),
    sellerId: z.string().trim(),
    amount: z
      .string()
      .refine(
        (v) => (nairaTextToKobo(v) ?? 0) > 0,
        'Enter an amount in naira, e.g. 2500 or 2500.50.',
      ),
    sellerNote: z.string().trim(),
    reason: z
      .string()
      .trim()
      .min(ADMIN_REASON_MIN, `Add a reason of at least ${ADMIN_REASON_MIN} characters.`)
      .max(ADMIN_REASON_MAX, `Keep the reason under ${ADMIN_REASON_MAX} characters.`),
    orderId: z.string().trim(),
    payoutId: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    const seller = v.debit === 'seller_available' || v.credit === 'seller_available';
    if (seller && !v.sellerId)
      ctx.addIssue({ code: 'custom', path: ['sellerId'], message: 'Enter the seller’s ID.' });
    if (seller && (v.sellerNote.length < 5 || v.sellerNote.length > 200)) {
      ctx.addIssue({
        code: 'custom',
        path: ['sellerNote'],
        message: 'Write the line the seller sees (5–200 characters).',
      });
    }
  });
type ProposeValues = z.infer<typeof proposeSchema>;

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className="text-sm text-error" data-testid={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ProposeDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: (a: Adjustment) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Propose an adjustment"
        description="Another finance admin (a super-admin above ₦500,000) must approve it before it posts. The seller sees only the line you write for them."
        testId="propose-dialog">
        <ProposeForm onOpenChange={onOpenChange} onDone={onDone} />
      </DialogContent>
    </Dialog>
  );
}

function ProposeForm({
  onOpenChange,
  onDone,
}: {
  onOpenChange: (o: boolean) => void;
  onDone: (a: Adjustment) => void;
}) {
  const queryClient = useQueryClient();
  // One key per opening: a double submit or a retry can't propose twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [serverError, setServerError] = useState<unknown>(null);
  const form = useForm<ProposeValues>({
    resolver: zodResolver(proposeSchema),
    defaultValues: {
      debit: 'marketing_budget',
      credit: 'seller_available',
      sellerId: '',
      amount: '',
      sellerNote: '',
      reason: '',
      orderId: '',
      payoutId: '',
    },
  });
  const [debit, credit] = useWatch({ control: form.control, name: ['debit', 'credit'] });
  const seller = debit === 'seller_available' || credit === 'seller_available';
  const e = form.formState.errors;
  const submit = form.handleSubmit(async (v) => {
    setServerError(null);
    try {
      const side = (account: string) => ({
        account: account as LedgerAccountKey,
        sellerId: account === 'seller_available' ? v.sellerId : null,
      });
      const a = await adminApi.proposeAdjustment({
        debit: side(v.debit),
        credit: side(v.credit),
        amountKobo: nairaTextToKobo(v.amount)!,
        sellerNote: seller ? v.sellerNote : undefined,
        reason: v.reason,
        orderId: v.orderId || undefined,
        payoutId: v.payoutId || undefined,
        idempotencyKey,
      });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'adjustments'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
      onOpenChange(false);
      onDone(a);
    } catch (err) {
      setServerError(err);
    }
  });
  const accountOptions = ADJUSTABLE.map((a) => (
    <option key={a.key} value={a.key}>
      {a.label}
    </option>
  ));
  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <Field id="propose-debit" label="From (debit)" error={e.debit?.message}>
          <Select id="propose-debit" data-testid="propose-debit" {...form.register('debit')}>
            {accountOptions}
          </Select>
        </Field>
        <Field id="propose-credit" label="To (credit)" error={e.credit?.message}>
          <Select id="propose-credit" data-testid="propose-credit" {...form.register('credit')}>
            {accountOptions}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field id="propose-amount" label="Amount (₦)" error={e.amount?.message}>
          <Input
            id="propose-amount"
            inputMode="decimal"
            data-testid="propose-amount"
            {...form.register('amount')}
          />
        </Field>
        {seller ? (
          <Field id="propose-seller" label="Seller ID" error={e.sellerId?.message}>
            <Input
              id="propose-seller"
              placeholder="usr_…"
              data-testid="propose-seller"
              {...form.register('sellerId')}
            />
          </Field>
        ) : null}
      </div>
      {seller ? (
        <Field
          id="propose-note"
          label="What the seller sees in Earnings"
          error={e.sellerNote?.message}>
          <Input
            id="propose-note"
            placeholder="e.g. Goodwill credit for a late payout"
            data-testid="propose-note"
            {...form.register('sellerNote')}
          />
        </Field>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Field id="propose-order" label="Order (optional)">
          <Input
            id="propose-order"
            placeholder="ord_…"
            data-testid="propose-order"
            {...form.register('orderId')}
          />
        </Field>
        <Field id="propose-payout" label="Payout (optional)">
          <Input
            id="propose-payout"
            placeholder="pyt_…"
            data-testid="propose-payout"
            {...form.register('payoutId')}
          />
        </Field>
      </div>
      <Field id="propose-reason" label="Reason (goes in the audit log)" error={e.reason?.message}>
        <Textarea id="propose-reason" data-testid="propose-reason" {...form.register('reason')} />
      </Field>
      {serverError ? (
        <div
          role="alert"
          className="rounded-md bg-error-bg p-3 text-sm text-error"
          data-testid="propose-error">
          {errorMessage(serverError)}
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting} data-testid="propose-confirm">
          {form.formState.isSubmitting ? 'Saving…' : 'Propose'}
        </Button>
      </div>
    </form>
  );
}

export function AdjustmentDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const myId = useMe().data?.id;
  const adj = useQuery({
    queryKey: queryKeys.adjustment(id),
    queryFn: () => adminApi.getAdjustment(id),
  });
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const decide = useMutation({
    mutationFn: (v: { decision: 'approve' | 'reject'; reason: string; version: number }) =>
      adminApi.decideAdjustment(id, v.decision, { reason: v.reason, expectedVersion: v.version }),
    onSuccess: (a: Adjustment) => {
      queryClient.setQueryData(queryKeys.adjustment(id), a);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'adjustments', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });
  if (adj.isLoading) return <LoadingRows testId="adjustment-loading" />;
  if (adj.error || !adj.data) {
    return (
      <ErrorState error={adj.error} onRetry={() => void adj.refetch()} testId="adjustment-error" />
    );
  }
  const a = adj.data;
  const row = (label: string, value: React.ReactNode, testId?: string) => (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right text-text" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-6" data-testid="adjustment-detail">
      <Link to="/adjustments" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Adjustments
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tabular-nums text-text">
              {formatKobo(a.amount.amountKobo)}
            </h1>
            <AdjustmentBadge status={a.status} testId="adjustment-status" />
            {a.needsSuperAdmin ? <Badge variant="outline">Needs a super-admin</Badge> : null}
          </div>
          <p className="text-sm text-text-muted">
            {accountLabel(a.debit.account)} → {accountLabel(a.credit.account)}
            {a.seller ? ` · ${a.seller.name}` : ''}
          </p>
        </div>
        {a.status === 'pending' ? (
          <div className="flex gap-2">
            {a.can.approve ? (
              <Button onClick={() => setDecision('approve')} data-testid="adjustment-approve">
                Approve and post
              </Button>
            ) : null}
            {a.can.reject ? (
              <Button
                variant="secondary"
                onClick={() => setDecision('reject')}
                data-testid="adjustment-reject">
                Reject
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {a.status === 'pending' && !a.can.approve ? (
        <Card className="bg-surface-muted" data-testid="adjustment-waiting">
          <p className="text-sm text-text">
            {a.proposedBy.id === myId
              ? 'You proposed this, so someone else has to approve it.'
              : a.needsSuperAdmin
                ? 'Above ₦500,000: a super-admin has to approve this.'
                : 'Waiting for an admin who can approve adjustments.'}
          </p>
        </Card>
      ) : null}
      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Proposal</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Proposed by', `${a.proposedBy.name} (${ROLE_LABEL[a.proposedBy.role]})`)}
            {row('Proposed', formatDateTime(a.proposedAt))}
            {row('Expires', formatDateTime(a.expiresAt))}
            {row('Reason', a.reason)}
            {a.sellerNote ? row('The seller sees', a.sellerNote, 'adjustment-seller-note') : null}
            {a.orderId ? row('Order', a.orderId) : null}
            {a.payoutId
              ? row(
                  'Payout',
                  <Link to={`/payouts/${encodeURIComponent(a.payoutId)}`} className="text-accent">
                    {a.payoutId}
                  </Link>,
                )
              : null}
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Decision</h2>
          {a.decidedBy ? (
            <dl className="divide-y divide-border text-sm" data-testid="adjustment-decision">
              {row('Decided by', `${a.decidedBy.name} (${ROLE_LABEL[a.decidedBy.role]})`)}
              {row('When', formatDateTime(a.decidedAt))}
              {row('Reason', a.decisionReason)}
              {a.postingId
                ? row(
                    'Ledger posting',
                    <Link
                      to={`/ledger/${encodeURIComponent(a.postingId)}`}
                      className="text-accent"
                      data-testid="adjustment-posting">
                      {a.postingId}
                    </Link>,
                  )
                : null}
            </dl>
          ) : (
            <p className="text-sm text-text-muted">
              {a.status === 'expired' ? 'Expired without a decision.' : 'Not decided yet.'}
            </p>
          )}
        </Card>
      </div>
      {decision ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setDecision(null)}
          title={
            decision === 'approve'
              ? `Approve ${formatKobo(a.amount.amountKobo)}`
              : 'Reject this adjustment'
          }
          description={
            decision === 'approve'
              ? 'The server posts it to the ledger at once. It can’t be undone; a mistake needs a new adjustment the other way.'
              : 'Nothing is posted. The proposer sees your reason.'
          }
          confirmLabel={decision === 'approve' ? 'Approve and post' : 'Reject'}
          destructive={decision === 'reject'}
          testId={`adjustment-${decision}-dialog`}
          onConfirm={(reason) => decide.mutateAsync({ decision, reason, version: a.version })}
          onStale={() => void adj.refetch()}
        />
      ) : null}
    </div>
  );
}
