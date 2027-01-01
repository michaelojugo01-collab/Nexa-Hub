import type {
  AdminPayout,
  AdminPayoutAction,
  AdminPayoutSummary,
  AdminPayoutsQuery,
  PayoutStatus,
} from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 25;
const FILTERS = ['view', 'status', 'sellerId', 'minNaira', 'maxNaira', 'sort'] as const;

const STATUS_LABEL: Record<PayoutStatus, string> = {
  scheduled: 'Scheduled',
  processing: 'Processing',
  paid: 'Paid',
  failed: 'Failed',
  retrying: 'Retrying',
  frozen: 'Frozen',
};
const STATUS_VARIANT: Record<PayoutStatus, 'neutral' | 'success' | 'warning' | 'error'> = {
  scheduled: 'neutral',
  processing: 'neutral',
  paid: 'success',
  failed: 'error',
  retrying: 'warning',
  frozen: 'error',
};

export function PayoutStatusBadge({
  p,
}: {
  p: Pick<AdminPayoutSummary, 'status' | 'paused' | 'frozenBy'>;
}) {
  return (
    <span className="flex items-center gap-1" data-testid="payout-status">
      <Badge variant={STATUS_VARIANT[p.status]}>{STATUS_LABEL[p.status]}</Badge>
      {p.paused ? <Badge variant="warning">Paused</Badge> : null}
      {p.frozenBy ? (
        <Badge variant="outline">
          {p.frozenBy === 'admin' ? 'By our team' : 'After failed attempts'}
        </Badge>
      ) : null}
    </span>
  );
}

/** Whole naira typed in a filter → kobo for the server (a unit change, not a money sum). */
const nairaToKobo = (v: string) => (/^\d+$/.test(v) ? Number(v) * 100 : undefined);

const h = createColumnHelper<typeof tableKitFeatures, AdminPayoutSummary>();
const columns = [
  h.accessor((p) => p.seller.name, {
    id: 'seller',
    header: 'Seller',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.seller.name}</span>
        <span className="text-xs text-text-muted">{row.original.seller.storeName ?? '—'}</span>
      </div>
    ),
  }),
  h.accessor((p) => p.amount.amountKobo, {
    id: 'amount',
    header: 'Amount',
    cell: ({ getValue }) => <span className="tabular-nums">{formatKobo(getValue())}</span>,
  }),
  h.accessor('status', {
    header: 'Status',
    cell: ({ row }) => <PayoutStatusBadge p={row.original} />,
  }),
  h.accessor('scheduledFor', {
    id: 'scheduled',
    header: 'Scheduled for',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
  h.accessor('attempts', { header: 'Attempts' }),
  h.accessor((p) => `${p.account.bankName} ${p.account.accountNumberMasked}`, {
    id: 'account',
    header: 'Bank',
  }),
  h.accessor('reference', { header: 'Reference' }),
];

/** F12 Part C: every payout, with the ones needing attention first-class. */
export function PayoutsPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const v = url.values;
  const query: AdminPayoutsQuery = {
    view: (v.view || 'all') as AdminPayoutsQuery['view'],
    status: (v.status || undefined) as AdminPayoutsQuery['status'],
    sellerId: v.sellerId || undefined,
    minKobo: nairaToKobo(v.minNaira),
    maxKobo: nairaToKobo(v.maxNaira),
    sort: (v.sort || undefined) as AdminPayoutsQuery['sort'],
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.payouts(query),
    queryFn: ({ signal }) => adminApi.listPayouts(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const tab = (key: string, label: string) => (
    <Button
      size="sm"
      variant={(v.view || 'all') === key ? 'primary' : 'secondary'}
      onClick={() => url.update({ view: key === 'all' ? null : key })}
      aria-pressed={(v.view || 'all') === key}
      data-testid={`payouts-view-${key}`}>
      {label}
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Payouts"
        description="Weekly payouts to sellers’ banks. Pause, retry or freeze one with a reason; the seller sees the server’s message, never your reason."
      />
      <div className="flex gap-2" role="group" aria-label="Views">
        {tab('all', 'All')}
        {tab('attention', 'Needs attention')}
        {tab('paused', 'Paused')}
      </div>
      <DataTable
        testId="payouts-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(p) => p.id}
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
        filtered={!!(v.status || v.sellerId || v.minNaira || v.maxNaira)}
        emptyTitle={v.view === 'attention' ? 'Nothing needs attention' : 'No payouts here'}
        onClearFilters={() =>
          url.update({ status: null, sellerId: null, minNaira: null, maxNaira: null })
        }
        onRowClick={(p) => navigate(`/payouts/${encodeURIComponent(p.id)}`)}
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="payouts-status">Status</Label>
              <Select
                id="payouts-status"
                value={v.status}
                onChange={(e) => url.update({ status: e.target.value || null })}
                data-testid="payouts-filter-status">
                <option value="">All</option>
                {Object.entries(STATUS_LABEL).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="payouts-seller">Seller ID</Label>
              <Input
                id="payouts-seller"
                defaultValue={v.sellerId}
                placeholder="usr_…"
                onBlur={(e) => url.update({ sellerId: e.target.value.trim() || null })}
                data-testid="payouts-filter-seller"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="payouts-min">From ₦</Label>
              <Input
                id="payouts-min"
                inputMode="numeric"
                className="w-28"
                defaultValue={v.minNaira}
                onBlur={(e) => url.update({ minNaira: e.target.value.replace(/\D/g, '') || null })}
                data-testid="payouts-filter-min"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="payouts-max">To ₦</Label>
              <Input
                id="payouts-max"
                inputMode="numeric"
                className="w-28"
                defaultValue={v.maxNaira}
                onBlur={(e) => url.update({ maxNaira: e.target.value.replace(/\D/g, '') || null })}
                data-testid="payouts-filter-max"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="payouts-sort">Sort</Label>
              <Select
                id="payouts-sort"
                value={v.sort}
                onChange={(e) => url.update({ sort: e.target.value || null })}
                data-testid="payouts-sort">
                <option value="">Newest date first</option>
                <option value="scheduled_asc">Oldest date first</option>
                <option value="amount_desc">Largest first</option>
              </Select>
            </div>
          </>
        }
      />
    </>
  );
}

const ACTIONS: {
  key: AdminPayoutAction;
  label: string;
  description: string;
  destructive?: boolean;
}[] = [
  {
    key: 'pause',
    label: 'Pause',
    description: 'The payout waits until you resume it. The seller sees that we’re checking it.',
  },
  {
    key: 'resume',
    label: 'Resume',
    description: 'The payout goes out on its date (or at once if that has passed).',
  },
  {
    key: 'retry',
    label: 'Retry now',
    description: 'Sends the payout to the bank again now. Make sure the reason it failed is fixed.',
  },
  {
    key: 'freeze',
    label: 'Freeze',
    description:
      'Stops this payout, retries included, until someone unfreezes it. Use it when you suspect fraud or a wrong account.',
    destructive: true,
  },
  {
    key: 'unfreeze',
    label: 'Unfreeze',
    description: 'The payout goes back to where it was before the freeze.',
  },
];

const ENTRY_LABEL: Record<AdminPayout['entries'][number]['type'], string> = {
  sale: 'Sale',
  tip: 'Tip',
  subscription: 'Membership',
  refund: 'Refund',
  reversal: 'Chargeback lost',
  payout: 'Payout',
  adjustment: 'Adjustment',
  referral: 'Referral earning',
  ambassador: 'Ambassador pay',
  airdrop: 'Airdrop',
  campaign: 'Campaign pay',
  ticket: 'Event tickets',
};

const HISTORY_LABEL: Record<string, string> = {
  created: 'Created',
  sent: 'Sent to the bank',
  paid: 'Paid',
  returned: 'Returned by the bank',
  retrying: 'Retrying',
  frozen: 'Frozen',
  unfrozen: 'Unfrozen',
  paused: 'Paused',
  resumed: 'Resumed',
  retried: 'Retried by our team',
};

export function PayoutDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const payout = useQuery({
    queryKey: queryKeys.payout(id),
    queryFn: () => adminApi.getPayout(id),
  });
  const [action, setAction] = useState<AdminPayoutAction | null>(null);
  const act = useMutation({
    mutationFn: (v: { action: AdminPayoutAction; reason: string; version: number }) =>
      adminApi.payoutAction(id, v.action, { reason: v.reason, expectedVersion: v.version }),
    onSuccess: (p: AdminPayout) => {
      queryClient.setQueryData(queryKeys.payout(id), p);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'payouts', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (payout.isLoading) return <LoadingRows testId="payout-loading" />;
  if (payout.error || !payout.data) {
    return (
      <ErrorState
        error={payout.error}
        onRetry={() => void payout.refetch()}
        testId="payout-error"
      />
    );
  }
  const p = payout.data;
  const current = ACTIONS.find((a) => a.key === action);

  return (
    <div className="flex flex-col gap-6" data-testid="payout-detail">
      <Link to="/payouts" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Payouts
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1
              className="text-2xl font-semibold tabular-nums text-text"
              data-testid="payout-amount">
              {formatKobo(p.amount.amountKobo)}
            </h1>
            <PayoutStatusBadge p={p} />
          </div>
          <p className="text-sm text-text-muted">
            {p.seller.name} · {p.reference} · scheduled for {formatDateTime(p.scheduledFor)}
          </p>
        </div>
        <div className="flex gap-2">
          {ACTIONS.filter((a) => p.can[a.key]).map((a) => (
            <Button
              key={a.key}
              variant={a.destructive ? 'destructive' : a.key === 'retry' ? 'primary' : 'secondary'}
              onClick={() => setAction(a.key)}
              data-testid={`payout-${a.key}`}>
              {a.label}
            </Button>
          ))}
        </div>
      </div>

      {p.notice ? (
        <Card className="bg-warning-bg" data-testid="payout-notice">
          <p className="text-sm text-text">
            <span className="font-medium">The seller sees: </span>
            {p.notice}
          </p>
        </Card>
      ) : null}
      {p.reason ? (
        <Card data-testid="payout-reason">
          <p className="text-sm text-text">
            <span className="font-medium">Why: </span>
            {p.reason}
          </p>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Seller and bank</h2>
          <dl className="divide-y divide-border text-sm">
            <div className="flex justify-between py-2">
              <dt className="text-text-muted">Seller</dt>
              <dd>
                <Link to={`/users/${encodeURIComponent(p.seller.userId)}`} className="text-accent">
                  {p.seller.name}
                </Link>
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-text-muted">Store</dt>
              <dd className="text-text">{p.seller.storeName ?? '—'}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-text-muted">Bank</dt>
              <dd className="text-text" data-testid="payout-account">
                {p.account.bankName} {p.account.accountNumberMasked}
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-text-muted">Attempts</dt>
              <dd className="text-text">{p.attempts}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-text-muted">Paid</dt>
              <dd className="text-text">{formatDateTime(p.paidAt)}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-text-muted">Ledger</dt>
              <dd>
                <Link to={`/ledger?payoutId=${encodeURIComponent(p.id)}`} className="text-accent">
                  Postings for this payout
                </Link>
              </dd>
            </div>
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">History</h2>
          <ol className="flex flex-col gap-2 text-sm" data-testid="payout-history">
            {p.history.map((e, i) => (
              <li key={i} className="flex flex-col">
                <span className="text-text">
                  {HISTORY_LABEL[e.action] ?? e.action}
                  {e.by ? ` · ${e.by.name} (${ROLE_LABEL[e.by.role]})` : ''}
                </span>
                <span className="text-xs text-text-muted">
                  {formatDateTime(e.at)}
                  {e.note ? ` · ${e.note}` : ''}
                </span>
              </li>
            ))}
          </ol>
        </Card>
        <Card className="col-span-2">
          <h2 className="mb-2 font-medium text-text">What it covers ({p.entries.length})</h2>
          <table className="w-full text-sm" data-testid="payout-entries">
            <thead className="text-left text-text-muted">
              <tr>
                <th className="py-1 font-normal">Entry</th>
                <th className="py-1 font-normal">Date</th>
                <th className="py-1 text-right font-normal">Seller gets</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {p.entries.map((e) => (
                <tr key={e.id}>
                  <td className="py-1 text-text">
                    {e.order?.productTitle ?? e.note ?? ENTRY_LABEL[e.type]}
                    {e.order ? (
                      <span className="text-xs text-text-muted"> · {e.order.id}</span>
                    ) : null}
                  </td>
                  <td className="py-1 text-text-muted">{formatDateTime(e.createdAt)}</td>
                  <td className="py-1 text-right tabular-nums text-text">
                    {formatKobo(e.net.amountKobo)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      {current ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setAction(null)}
          title={`${current.label}: ${formatKobo(p.amount.amountKobo)} to ${p.seller.name}`}
          description={current.description}
          confirmLabel={current.label}
          destructive={current.destructive}
          typedConfirmation={current.key === 'freeze' ? p.seller.name : undefined}
          testId={`payout-${current.key}-dialog`}
          onConfirm={(reason) =>
            act.mutateAsync({ action: current.key, reason, version: p.version })
          }
          onStale={() => void payout.refetch()}
        />
      ) : null}
    </div>
  );
}
