import { zodResolver } from '@hookform/resolvers/zod';
import {
  ADMIN_REASON_MAX,
  ADMIN_REASON_MIN,
  type Airdrop,
  type AirdropBudget,
  type AirdropStatus,
} from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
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
import { nairaTextToKobo } from '@/lib/naira';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';
import { useUrlState } from '@/lib/url-state';

/**
 * R12 airdrops: real money from the marketing budget to sellers. One admin proposes, a
 * different one approves; the caps, the budget left and who may decide are the server's.
 */

const PAGE_SIZE = 25;
const STATUS: Record<
  AirdropStatus,
  { label: string; variant: 'warning' | 'success' | 'error' | 'outline' }
> = {
  pending: { label: 'Waiting for approval', variant: 'warning' },
  sent: { label: 'Sent', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'error' },
  expired: { label: 'Expired', variant: 'outline' },
};
const money = (m: { amountKobo: number }) => formatKobo(m.amountKobo);

const h = createColumnHelper<typeof tableKitFeatures, Airdrop>();
const columns = [
  h.accessor((a) => money(a.amount), {
    id: 'amount',
    header: 'Each',
    enableHiding: false,
    cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
  }),
  h.accessor((a) => a.recipients.length, { id: 'sellers', header: 'Sellers' }),
  h.accessor((a) => money(a.total), {
    id: 'total',
    header: 'Total',
    cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
  }),
  h.accessor('sellerReason', { header: 'For' }),
  h.accessor('status', {
    header: 'Status',
    cell: ({ getValue }) => (
      <Badge variant={STATUS[getValue()].variant}>{STATUS[getValue()].label}</Badge>
    ),
  }),
  h.accessor((a) => a.proposedBy.name, { id: 'proposedBy', header: 'Proposed by' }),
  h.accessor('proposedAt', {
    header: 'Proposed',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];

function Budget({ budget: b }: { budget: AirdropBudget }) {
  const item = (label: string, value: string, id: string, strong = false) => (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd
        className={
          strong
            ? 'text-xl font-semibold tabular-nums text-text'
            : 'text-base tabular-nums text-text'
        }
        data-testid={`budget-${id}`}>
        {value}
      </dd>
    </div>
  );
  return (
    <Card data-testid="airdrop-budget">
      <dl className="grid grid-cols-3 gap-4">
        {item('Left this month', money(b.remaining), 'remaining', true)}
        {item('Sent this month', money(b.sentThisMonth), 'sent')}
        {item('Waiting for approval', money(b.waiting), 'waiting')}
        {item('Monthly budget', money(b.monthlyCap), 'monthly')}
        {item('Most for one airdrop, per seller', money(b.perAirdropCap), 'per-airdrop')}
        {item('Most per seller, per month', money(b.perSellerMonthlyCap), 'per-seller')}
      </dl>
    </Card>
  );
}

/** /airdrops (`?challenge=chl_…` opens the form with that challenge's winners). */
export function AirdropsPage() {
  const url = useUrlState(['status', 'challenge'] as const);
  const navigate = useNavigate();
  const me = useMe().data;
  const [proposing, setProposing] = useState(false);
  const challengeId = url.values.challenge;
  const query = {
    status: (url.values.status || undefined) as AirdropStatus | undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.airdrops(query),
    queryFn: ({ signal }) => adminApi.listAirdrops(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const canPropose = hasPermission(me, 'airdrops.propose');
  const close = () => {
    setProposing(false);
    if (challengeId) url.update({ challenge: null });
  };
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Airdrops"
        description="Money from the marketing budget to sellers. One admin proposes, a different one approves, and it lands in their Earnings at once. It never counts as sales. To undo one, propose a ledger adjustment."
        actions={
          canPropose ? (
            <Button onClick={() => setProposing(true)} data-testid="airdrops-propose">
              <Plus aria-hidden className="h-4 w-4" /> Propose an airdrop
            </Button>
          ) : null
        }
      />
      {list.data ? <Budget budget={list.data.budget} /> : null}
      <DataTable
        testId="airdrops-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(a) => a.id}
        isLoading={list.isLoading}
        isFetching={list.isFetching && !list.isLoading}
        error={list.error}
        onRetry={() => void list.refetch()}
        total={undefined}
        pageNumber={url.pageNumber}
        pageSize={PAGE_SIZE}
        hasNext={!!list.data?.nextCursor}
        onNext={() => list.data?.nextCursor && url.nextPage(list.data.nextCursor)}
        onPrev={url.prevPage}
        hiddenColumns={url.hiddenColumns}
        onHiddenColumnsChange={url.setHiddenColumns}
        filtered={!!url.values.status}
        emptyTitle="No airdrops yet"
        onClearFilters={() => url.update({ status: null })}
        onRowClick={(a) => navigate(`/airdrops/${encodeURIComponent(a.id)}`)}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="airdrops-status">Status</Label>
            <Select
              id="airdrops-status"
              value={url.values.status}
              onChange={(e) => url.update({ status: e.target.value || null })}
              data-testid="airdrops-filter-status">
              <option value="">All</option>
              {Object.entries(STATUS).map(([k, s]) => (
                <option key={k} value={k}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      {canPropose && (proposing || challengeId) ? (
        <Dialog open onOpenChange={(o) => !o && close()}>
          <DialogContent
            title="Propose an airdrop"
            description="A different finance admin or super-admin must approve it before any money moves."
            testId="airdrop-dialog">
            <ProposeLoader challengeId={challengeId || null} onClose={close} />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** Loads the winners first when the airdrop is a challenge's reward. */
function ProposeLoader({
  challengeId,
  onClose,
}: {
  challengeId: string | null;
  onClose: () => void;
}) {
  const challenge = useQuery({
    queryKey: queryKeys.challenge(challengeId ?? ''),
    queryFn: () => adminApi.getChallenge(challengeId!),
    enabled: !!challengeId,
  });
  if (challengeId && challenge.isLoading) {
    return <LoadingRows rows={3} testId="airdrop-winners-loading" />;
  }
  if (challengeId && !challenge.data) {
    return (
      <ErrorState
        error={challenge.error}
        onRetry={() => void challenge.refetch()}
        testId="airdrop-winners-error"
      />
    );
  }
  return (
    <ProposeForm
      challengeId={challengeId}
      sellers={challenge.data?.winners.map((w) => w.userId).join('\n') ?? ''}
      sellerReason={challenge.data ? `winning ${challenge.data.name}`.slice(0, 60) : ''}
      onClose={onClose}
    />
  );
}

const ids = (text: string) => text.split(/[\s,]+/).filter(Boolean);
const schema = z.object({
  sellers: z.string().refine((v) => ids(v).length > 0, 'Enter at least one seller ID.'),
  amount: z
    .string()
    .refine((v) => (nairaTextToKobo(v) ?? 0) > 0, 'Enter an amount in naira, e.g. 15000.'),
  sellerReason: z.string().trim().min(3, 'Write what it is for (3–60 characters).').max(60),
  reason: z
    .string()
    .trim()
    .min(ADMIN_REASON_MIN, `Add a reason of at least ${ADMIN_REASON_MIN} characters.`)
    .max(ADMIN_REASON_MAX, `Keep the reason under ${ADMIN_REASON_MAX} characters.`),
});
type Values = z.infer<typeof schema>;

function ProposeForm({
  challengeId,
  sellers,
  sellerReason,
  onClose,
}: {
  challengeId: string | null;
  sellers: string;
  sellerReason: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // One key per opening: a double submit or a retry can't propose twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [serverError, setServerError] = useState<unknown>(null);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { sellers, amount: '', sellerReason, reason: '' },
  });
  const e = form.formState.errors;
  const submit = form.handleSubmit(async (v) => {
    setServerError(null);
    try {
      const a = await adminApi.proposeAirdrop({
        sellerIds: ids(v.sellers),
        amountKobo: nairaTextToKobo(v.amount)!,
        sellerReason: v.sellerReason,
        reason: v.reason,
        challengeId: challengeId ?? undefined,
        idempotencyKey,
      });
      queryClient.setQueryData(queryKeys.airdrop(a.id), a);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'airdrops', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
      onClose();
      void navigate(`/airdrops/${encodeURIComponent(a.id)}`);
    } catch (err) {
      setServerError(err);
    }
  });
  const field = (id: string, label: string, error: string | undefined, input: ReactNode) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      {input}
      {error ? (
        <p className="text-sm text-error" data-testid={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      {field(
        'airdrop-sellers',
        'Seller IDs (one per line)',
        e.sellers?.message,
        <Textarea
          id="airdrop-sellers"
          placeholder="usr_…"
          data-testid="airdrop-sellers"
          {...form.register('sellers')}
        />,
      )}
      {field(
        'airdrop-amount',
        'Amount for each seller (₦)',
        e.amount?.message,
        <Input
          id="airdrop-amount"
          inputMode="decimal"
          data-testid="airdrop-amount"
          {...form.register('amount')}
        />,
      )}
      {field(
        'airdrop-for',
        'What it is for (sellers read “Nexa sent you ₦… for …”)',
        e.sellerReason?.message,
        <Input
          id="airdrop-for"
          placeholder="winning the Year-end sprint"
          data-testid="airdrop-for"
          {...form.register('sellerReason')}
        />,
      )}
      {field(
        'airdrop-reason',
        'Reason (goes in the audit log)',
        e.reason?.message,
        <Textarea id="airdrop-reason" data-testid="airdrop-reason" {...form.register('reason')} />,
      )}
      {serverError ? (
        <div
          role="alert"
          className="rounded-md bg-error-bg p-3 text-sm text-error"
          data-testid="airdrop-error">
          {errorMessage(serverError)}
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting} data-testid="airdrop-submit">
          {form.formState.isSubmitting ? 'Saving…' : 'Propose'}
        </Button>
      </div>
    </form>
  );
}

const row = (label: string, value: ReactNode, testId?: string) => (
  <div className="flex justify-between gap-4 py-2">
    <dt className="text-text-muted">{label}</dt>
    <dd className="text-right text-text" data-testid={testId}>
      {value}
    </dd>
  </div>
);

/** /airdrops/:id: the proposal, who gets it, and the second person's decision. */
export function AirdropDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const me = useMe().data;
  const canSeeLedger = !!me?.sections.includes('ledger');
  const one = useQuery({ queryKey: queryKeys.airdrop(id), queryFn: () => adminApi.getAirdrop(id) });
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const decide = useMutation({
    mutationFn: (v: { decision: 'approve' | 'reject'; reason: string; version: number }) =>
      adminApi.decideAirdrop(id, v.decision, { reason: v.reason, expectedVersion: v.version }),
    onSuccess: (a) => {
      queryClient.setQueryData(queryKeys.airdrop(id), a);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'airdrops', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });
  if (one.isLoading) return <LoadingRows testId="airdrop-loading" />;
  if (one.error || !one.data) {
    return (
      <ErrorState
        error={one.error}
        onRetry={() => void one.refetch()}
        testId="airdrop-detail-error"
      />
    );
  }
  const a = one.data;
  return (
    <div className="flex flex-col gap-6" data-testid="airdrop-detail">
      <Link to="/airdrops" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Airdrops
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tabular-nums text-text">{money(a.total)}</h1>
            <Badge variant={STATUS[a.status].variant} data-testid="airdrop-status">
              {STATUS[a.status].label}
            </Badge>
          </div>
          <p className="text-sm text-text-muted">
            {money(a.amount)} each to {a.recipients.length}{' '}
            {a.recipients.length === 1 ? 'seller' : 'sellers'}, for {a.sellerReason}
          </p>
        </div>
        <div className="flex gap-2">
          {a.can.approve ? (
            <Button onClick={() => setDecision('approve')} data-testid="airdrop-approve">
              Approve and send
            </Button>
          ) : null}
          {a.can.reject ? (
            <Button
              variant="secondary"
              onClick={() => setDecision('reject')}
              data-testid="airdrop-reject">
              Reject
            </Button>
          ) : null}
        </div>
      </div>
      {a.status === 'pending' && !a.can.approve ? (
        <Card className="bg-surface-muted" data-testid="airdrop-waiting">
          <p className="text-sm text-text">
            {a.proposedBy.id === me?.id
              ? 'You proposed this, so someone else has to approve it.'
              : 'Waiting for an admin who can approve airdrops.'}
          </p>
        </Card>
      ) : null}
      <div className="grid grid-cols-2 items-start gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Proposal</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Proposed by', `${a.proposedBy.name} (${ROLE_LABEL[a.proposedBy.role]})`)}
            {row('Proposed', formatDateTime(a.proposedAt))}
            {a.status === 'pending' ? row('Expires', formatDateTime(a.expiresAt)) : null}
            {row('Reason', a.reason)}
            {a.challengeId
              ? row(
                  'Challenge',
                  <Link
                    to={`/challenges/${encodeURIComponent(a.challengeId)}`}
                    className="text-accent">
                    {a.challengeId}
                  </Link>,
                )
              : null}
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Decision</h2>
          {a.decidedBy ? (
            <dl className="divide-y divide-border text-sm" data-testid="airdrop-decision">
              {row('Decided by', `${a.decidedBy.name} (${ROLE_LABEL[a.decidedBy.role]})`)}
              {row('When', formatDateTime(a.decidedAt))}
              {row('Reason', a.decisionReason)}
            </dl>
          ) : (
            <p className="text-sm text-text-muted">
              {a.status === 'expired' ? 'Expired without a decision.' : 'Not decided yet.'}
            </p>
          )}
        </Card>
        <Card className="col-span-2">
          <h2 className="mb-2 font-medium text-text">Sellers</h2>
          <table className="w-full text-sm" data-testid="airdrop-recipients">
            <thead>
              <tr className="text-left text-text-muted">
                <th className="py-1 pr-3 font-normal">Seller</th>
                <th className="py-1 pr-3 font-normal">Store</th>
                <th className="py-1 pr-3 font-normal">Gets</th>
                <th className="py-1 font-normal">Ledger posting</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {a.recipients.map((r) => (
                <tr key={r.userId}>
                  <td className="py-2 pr-3">{r.name}</td>
                  <td className="py-2 pr-3 text-text-muted">{r.storeName ?? '—'}</td>
                  <td className="py-2 pr-3 tabular-nums">{money(a.amount)}</td>
                  <td className="py-2">
                    {r.postingId && canSeeLedger ? (
                      <Link
                        to={`/ledger/${encodeURIComponent(r.postingId)}`}
                        className="text-accent">
                        {r.postingId}
                      </Link>
                    ) : (
                      (r.postingId ?? '—')
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
      {decision ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setDecision(null)}
          title={decision === 'approve' ? `Send ${money(a.total)}` : 'Reject this airdrop'}
          description={
            decision === 'approve'
              ? `Each seller gets ${money(a.amount)} in their Earnings at once, from the marketing budget. Undoing it needs a ledger adjustment.`
              : 'Nothing is sent. The proposer sees your reason.'
          }
          confirmLabel={decision === 'approve' ? 'Approve and send' : 'Reject'}
          destructive={decision === 'reject'}
          testId={`airdrop-${decision}-dialog`}
          onConfirm={(reason) => decide.mutateAsync({ decision, reason, version: a.version })}
          onStale={() => void one.refetch()}
        />
      ) : null}
    </div>
  );
}
