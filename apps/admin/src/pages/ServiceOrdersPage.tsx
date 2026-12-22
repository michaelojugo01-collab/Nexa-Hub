import type { AdminServiceOrder } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { ServiceWork } from '@/components/ServiceWork';
import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';

/**
 * R9 Part B: service orders and their escrow. The server runs the timers and says what this
 * admin may do (`can`). Release to the seller or refund the buyer in full (never partial), each
 * with a reason, the typed order id and the expected version, audited. Problems are decided in
 * Disputes; this is for when an order must be settled by hand.
 */

const PAGE_SIZE = 25;
const FILTERS = ['stage', 'late'] as const;
type Stage = AdminServiceOrder['stage'];
type Variant = 'neutral' | 'success' | 'warning' | 'error';

const STAGE: Record<Stage, { label: string; variant: Variant }> = {
  awaiting_payment: { label: 'Waiting for payment', variant: 'neutral' },
  payment_closed: { label: 'Not paid', variant: 'neutral' },
  needs_requirements: { label: 'Waiting for the brief', variant: 'neutral' },
  in_progress: { label: 'In progress', variant: 'neutral' },
  revision: { label: 'Changes asked for', variant: 'neutral' },
  delivered: { label: 'Delivered', variant: 'neutral' },
  completed: { label: 'Completed', variant: 'success' },
  disputed: { label: 'Problem reported', variant: 'warning' },
  refunded: { label: 'Refunded', variant: 'neutral' },
};
const STAGE_FILTER: Stage[] = [
  'needs_requirements',
  'in_progress',
  'revision',
  'delivered',
  'disputed',
  'completed',
  'refunded',
];

function StageBadge({ stage, testId }: { stage: Stage; testId?: string }) {
  return (
    <Badge variant={STAGE[stage].variant} data-testid={testId}>
      {STAGE[stage].label}
    </Badge>
  );
}

const h = createColumnHelper<typeof tableKitFeatures, AdminServiceOrder>();
const columns = [
  h.accessor('title', {
    header: 'Order',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.title}</span>
        <span className="text-xs text-text-muted">
          {row.original.packageName} · {row.original.id}
        </span>
      </div>
    ),
  }),
  h.accessor((o) => o.seller.storeName ?? o.seller.name, { id: 'seller', header: 'Seller' }),
  h.accessor((o) => o.buyer.firstName, { id: 'buyer', header: 'Buyer' }),
  h.accessor('stage', {
    header: 'Stage',
    cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">
        <StageBadge stage={row.original.stage} />
        {row.original.late ? <Badge variant="error">Late</Badge> : null}
      </div>
    ),
  }),
  h.accessor('total', {
    header: 'Paid',
    cell: ({ getValue }) => (
      <span className="tabular-nums">{formatKobo(getValue().amountKobo)}</span>
    ),
  }),
  h.accessor((o) => o.money.label, { id: 'money', header: 'Money' }),
  h.accessor('dueAt', { header: 'Due', cell: ({ getValue }) => formatDateTime(getValue()) }),
];

/** /service-orders */
export function ServiceOrdersPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const v = url.values;
  const query = {
    stage: (v.stage || undefined) as Stage | undefined,
    late: v.late === 'true' ? true : undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.serviceOrders(query),
    queryFn: () => adminApi.listServiceOrders(query),
    placeholderData: keepPreviousData,
  });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Service orders"
        description="Work paid for up front. The money stays in escrow until the buyer approves, or 72 hours after delivery."
      />
      <DataTable
        testId="service-orders-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(o) => o.id}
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
        filtered={!!(v.stage || v.late)}
        emptyTitle="No service orders here"
        onClearFilters={() => url.update({ stage: null, late: null })}
        onRowClick={(o) => navigate(`/service-orders/${encodeURIComponent(o.id)}`)}
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="service-stage">Stage</Label>
              <Select
                id="service-stage"
                value={v.stage}
                onChange={(e) => url.update({ stage: e.target.value || null })}
                data-testid="service-filter-stage">
                <option value="">All</option>
                {STAGE_FILTER.map((s) => (
                  <option key={s} value={s}>
                    {STAGE[s].label}
                  </option>
                ))}
              </Select>
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-text">
              <input
                type="checkbox"
                checked={v.late === 'true'}
                onChange={(e) => url.update({ late: e.target.checked ? 'true' : null })}
                data-testid="service-filter-late"
              />
              Late only
            </label>
          </>
        }
      />
    </div>
  );
}

type Act = 'force-release' | 'force-refund';
const ACT: Record<Act, { label: string; title: string; body: string }> = {
  'force-release': {
    label: 'Release to the seller',
    title: 'Release the escrow to the seller',
    body: 'The order is marked complete and the seller is paid, even if the buyer hasn’t approved. The buyer and the seller are told. This can’t be undone.',
  },
  'force-refund': {
    label: 'Refund the buyer in full',
    title: 'Refund the buyer in full',
    body: 'The buyer gets everything they paid back from escrow and the order ends. The buyer and the seller are told. This can’t be undone.',
  },
};

/** /service-orders/:id */
export function ServiceOrderDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: queryKeys.serviceOrder(id),
    queryFn: () => adminApi.getServiceOrder(id),
  });
  const [acting, setActing] = useState<Act | null>(null);
  const act = useMutation({
    mutationFn: (v: { action: Act; reason: string; version: number }) =>
      adminApi.actOnServiceOrder(id, v.action, { reason: v.reason, expectedVersion: v.version }),
    onSuccess: (d) => {
      queryClient.setQueryData(queryKeys.serviceOrder(id), d);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'service-orders', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'disputes'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (detail.isLoading) return <LoadingRows testId="service-order-loading" />;
  if (detail.error || !detail.data) {
    return (
      <ErrorState
        error={detail.error}
        onRetry={() => void detail.refetch()}
        testId="service-order-error"
      />
    );
  }
  const o = detail.data;
  const row = (label: string, value: string, testId?: string) => (
    <div key={label} className="flex justify-between gap-4 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right text-text" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-6" data-testid="service-order-detail">
      <Link to="/service-orders" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Service orders
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{o.title}</h1>
            <StageBadge stage={o.stage} testId="service-order-stage" />
            {o.late ? <Badge variant="error">Late</Badge> : null}
          </div>
          <p className="text-sm text-text-muted">
            {o.id} · {o.packageName}
            {o.retainerPeriod ? ` · Monthly retainer, ${o.retainerPeriod}` : ''}
          </p>
        </div>
        <div className="flex gap-2">
          {o.can.forceRelease ? (
            <Button
              variant="secondary"
              onClick={() => setActing('force-release')}
              data-testid="service-order-force-release">
              {ACT['force-release'].label}
            </Button>
          ) : null}
          {o.can.forceRefund ? (
            <Button
              variant="destructive"
              onClick={() => setActing('force-refund')}
              data-testid="service-order-force-refund">
              {ACT['force-refund'].label}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Order and escrow</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Money', o.money.label, 'service-order-money')}
            {row('Buyer paid', formatKobo(o.total.amountKobo))}
            {row('Nexa fee', formatKobo(o.fee.amountKobo))}
            {row('Seller receives', formatKobo(o.sellerReceives.amountKobo))}
            {row('Buyer', o.buyer.firstName)}
            {row('Seller', o.seller.storeName ?? o.seller.name)}
            {row(
              'Seller has declined',
              `${o.sellerDeclines.declined} of ${o.sellerDeclines.orders} orders`,
              'service-order-declines',
            )}
            {row('Changes used', `${o.revisions.used} of ${o.revisions.allowed}`)}
          </dl>
          <h3 className="mb-1 mt-4 font-medium text-text">Timers</h3>
          <dl className="divide-y divide-border text-sm" data-testid="service-order-timers">
            {row('Paid', formatDateTime(o.paidAt))}
            {row('Seller can decline until', formatDateTime(o.declineClosesAt))}
            {row('Due', formatDateTime(o.dueAt))}
            {row('Buyer can cancel if late from', formatDateTime(o.cancelableAt))}
            {row('Approves itself', formatDateTime(o.autoReleaseAt))}
          </dl>
        </Card>
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-medium text-text">What happened</h2>
            <span className="flex gap-3 text-sm">
              {o.disputeId ? (
                <Link
                  to={`/disputes/${encodeURIComponent(o.disputeId)}`}
                  className="text-accent"
                  data-testid="service-order-dispute-link">
                  See the problem
                </Link>
              ) : null}
              <Link
                to={`/audit-log?targetType=order&targetId=${encodeURIComponent(o.id)}`}
                className="text-accent">
                See the audit log
              </Link>
            </span>
          </div>
          <ol className="flex flex-col gap-2 text-sm" data-testid="service-order-timeline">
            {o.timeline.map((e) => (
              <li key={e.id} className="flex justify-between gap-3">
                <span className="text-text">
                  {e.title}
                  {e.text ? <span className="block text-text-muted">{e.text}</span> : null}
                </span>
                <span className="shrink-0 text-text-muted">{formatDateTime(e.at)}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>
      <ServiceWork order={o} />

      {acting ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && setActing(null)}
          title={ACT[acting].title}
          description={ACT[acting].body}
          confirmLabel={ACT[acting].label}
          destructive={acting === 'force-refund'}
          typedConfirmation={o.id}
          testId={`service-order-${acting}-dialog`}
          onConfirm={(reason) => act.mutateAsync({ action: acting, reason, version: o.version })}
          onStale={() => void detail.refetch()}>
          <p className="text-sm text-text-muted">
            {o.disputeId && o.stage === 'disputed'
              ? 'This also settles the open problem the same way. '
              : ''}
            Both sides see our decision, never your reason.
          </p>
        </ReasonDialog>
      ) : null}
    </div>
  );
}
