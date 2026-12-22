import type {
  AdminPhysicalOrder,
  OrderStatus,
  PhysicalStage,
  ReturnStatus,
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
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';

/**
 * R5 Part B: physical orders for support and finance. Nexa decides only what reaches it (an
 * escalated return or a reported problem); the server says what this admin may do (`can`).
 * Release to the seller or refund the buyer in full (never partial), each with a reason and
 * the expected version, audited. Buyer: first name only; never an address or a phone.
 * Also the courier adapter's health and the WhatsApp message log (numbers masked).
 */

const PAGE_SIZE = 25;
const words = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
const FILTERS = ['status', 'needsNexa'] as const;
type Variant = 'neutral' | 'success' | 'warning' | 'error';

const STAGE: Record<PhysicalStage, { label: string; variant: Variant }> = {
  awaiting_payment: { label: 'Waiting for payment', variant: 'neutral' },
  to_accept: { label: 'Waiting for the seller', variant: 'warning' },
  to_pack: { label: 'Accepted', variant: 'neutral' },
  to_dispatch: { label: 'Packed', variant: 'neutral' },
  in_transit: { label: 'On the way', variant: 'neutral' },
  ready_for_pickup: { label: 'Ready for pickup', variant: 'neutral' },
  delivered: { label: 'Delivered', variant: 'neutral' },
  done: { label: 'Completed', variant: 'success' },
  returns: { label: 'Return', variant: 'warning' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

const RETURN: Record<ReturnStatus, string> = {
  requested: 'Waiting for the seller',
  approved: 'Approved',
  declined: 'Declined',
  escalated: 'Nexa to decide',
  received: 'Item returned',
  refunded: 'Refunded',
  closed: 'Closed',
};

const STATUS_FILTER: { value: OrderStatus; label: string }[] = [
  { value: 'paid', label: 'Paid, waiting for the seller' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'dispatched', label: 'Sent' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'confirmed', label: 'Completed' },
  { value: 'returned', label: 'Return' },
  { value: 'refunded', label: 'Refunded' },
];

function StageBadge({ stage, testId }: { stage: PhysicalStage; testId?: string }) {
  return (
    <Badge variant={STAGE[stage].variant} data-testid={testId}>
      {STAGE[stage].label}
    </Badge>
  );
}

const h = createColumnHelper<typeof tableKitFeatures, AdminPhysicalOrder>();
const columns = [
  h.accessor('number', {
    header: 'Order',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.number}</span>
        <span className="text-xs text-text-muted">{row.original.id}</span>
      </div>
    ),
  }),
  h.accessor((o) => o.seller.storeName ?? o.seller.name, { id: 'seller', header: 'Seller' }),
  h.accessor((o) => o.buyer.firstName ?? '—', { id: 'buyer', header: 'Buyer' }),
  h.accessor('stage', {
    header: 'Stage',
    cell: ({ getValue }) => <StageBadge stage={getValue()} />,
  }),
  h.accessor('total', {
    header: 'Total',
    cell: ({ getValue }) => (
      <span className="tabular-nums">{formatKobo(getValue().amountKobo)}</span>
    ),
  }),
  h.accessor('needsNexa', {
    header: 'Needs Nexa',
    cell: ({ getValue }) =>
      getValue() ? (
        <Badge variant="warning" data-testid="physical-needs-nexa">
          Needs a decision
        </Badge>
      ) : (
        '—'
      ),
  }),
  h.accessor((o) => o.release.label, { id: 'money', header: 'Money' }),
];

/** /physical-orders */
export function PhysicalOrdersPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const v = url.values;
  const query = {
    status: (v.status || undefined) as OrderStatus | undefined,
    needsNexa: v.needsNexa === 'true' ? true : undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.physicalOrders(query),
    queryFn: () => adminApi.listPhysicalOrders(query),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Physical orders"
        description="Orders for things that are delivered. Nexa decides only escalated returns and reported problems; the money stays held until then."
      />
      <DataTable
        testId="physical-orders-table"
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
        filtered={!!(v.status || v.needsNexa)}
        emptyTitle="No physical orders here"
        onClearFilters={() => url.update({ status: null, needsNexa: null })}
        onRowClick={(o) => navigate(`/physical-orders/${encodeURIComponent(o.id)}`)}
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="physical-status">Status</Label>
              <Select
                id="physical-status"
                value={v.status}
                onChange={(e) => url.update({ status: e.target.value || null })}
                data-testid="physical-filter-status">
                <option value="">All</option>
                {STATUS_FILTER.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="physical-needs-nexa">Needs Nexa</Label>
              <Select
                id="physical-needs-nexa"
                value={v.needsNexa}
                onChange={(e) => url.update({ needsNexa: e.target.value || null })}
                data-testid="physical-filter-needs-nexa">
                <option value="">All</option>
                <option value="true">Needs a decision</option>
              </Select>
            </div>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-4">
        <CouriersCard />
        <WhatsappLogCard />
      </div>
    </div>
  );
}

function CouriersCard() {
  const status = useQuery({
    queryKey: queryKeys.couriers,
    queryFn: () => adminApi.getCourierStatus(),
  });
  return (
    <Card data-testid="couriers">
      <h2 className="mb-3 font-medium text-text">Couriers</h2>
      {status.isLoading ? (
        <LoadingRows testId="couriers-loading" />
      ) : status.error || !status.data ? (
        <ErrorState
          error={status.error}
          onRetry={() => void status.refetch()}
          testId="couriers-error"
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {status.data.providers.map((p) => (
            <li key={p.key} className="flex flex-col gap-1" data-testid={`courier-${p.key}`}>
              <div className="flex items-center gap-2">
                <span className="text-text">{p.name}</span>
                {p.active ? <Badge variant="outline">In use</Badge> : null}
                <Badge variant={p.up ? 'success' : 'error'} data-testid={`courier-${p.key}-up`}>
                  {p.up ? 'Answering' : 'Not answering'}
                </Badge>
              </div>
              {p.lastErrors.length ? (
                <ul className="text-xs text-text-muted">
                  {p.lastErrors.map((e, i) => (
                    <li key={i}>
                      {formatDateTime(e.at)} · {e.operation} · {e.message}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-text-muted">No recent errors.</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const TEMPLATE: Record<string, string> = {
  order_confirmation: 'Order confirmation',
  payment_receipt: 'Payment receipt',
  dispatch: 'Sent',
};

function WhatsappLogCard() {
  const log = useQuery({
    queryKey: queryKeys.whatsappMessages,
    queryFn: () => adminApi.listWhatsappMessages({ limit: 20 }),
  });
  return (
    <Card data-testid="whatsapp-log">
      <h2 className="mb-3 font-medium text-text">WhatsApp messages</h2>
      {log.isLoading ? (
        <LoadingRows testId="whatsapp-log-loading" />
      ) : log.error || !log.data ? (
        <ErrorState
          error={log.error}
          onRetry={() => void log.refetch()}
          testId="whatsapp-log-error"
        />
      ) : log.data.data.length === 0 ? (
        <p className="text-sm text-text-muted" data-testid="whatsapp-log-empty">
          No messages yet. Buyers turn WhatsApp updates on at checkout.
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-text-muted">
              <th className="py-1 pr-3 font-normal">Message</th>
              <th className="py-1 pr-3 font-normal">To</th>
              <th className="py-1 pr-3 font-normal">Status</th>
              <th className="py-1 pr-3 font-normal">Sent</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {log.data.data.map((m) => (
              <tr key={m.id} data-testid={`whatsapp-${m.id}`}>
                <td className="py-2 pr-3 text-text">
                  {TEMPLATE[m.template] ?? m.template}
                  <span className="block text-xs text-text-muted">{m.orderId}</span>
                </td>
                <td className="py-2 pr-3 tabular-nums text-text">{m.to}</td>
                <td className="py-2 pr-3">
                  <Badge
                    variant={
                      m.status === 'failed'
                        ? 'error'
                        : m.status === 'delivered'
                          ? 'success'
                          : 'neutral'
                    }>
                    {m.status === 'failed'
                      ? 'Failed'
                      : m.status === 'delivered'
                        ? 'Delivered'
                        : 'Sent'}
                  </Badge>
                  {m.error ? (
                    <span className="block text-xs text-text-muted">{m.error}</span>
                  ) : null}
                </td>
                <td className="py-2 pr-3 text-text-muted">{formatDateTime(m.sentAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

type Act = 'force-confirm' | 'refund';
const ACT: Record<Act, { label: string; title: string; body: string; destructive: boolean }> = {
  'force-confirm': {
    label: 'Release to the seller',
    title: 'Release the money to the seller',
    body: 'The order is marked complete and the seller’s money is released. The buyer and the seller are told.',
    destructive: false,
  },
  refund: {
    label: 'Refund the buyer in full',
    title: 'Refund the buyer in full',
    body: 'The buyer gets everything they paid back. If the seller was already paid, it comes back from their earnings. This can’t be undone.',
    destructive: true,
  },
};

/** /physical-orders/:id */
export function PhysicalOrderDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: queryKeys.physicalOrder(id),
    queryFn: () => adminApi.getPhysicalOrder(id),
  });
  const [acting, setActing] = useState<Act | null>(null);
  const act = useMutation({
    mutationFn: (v: { action: Act; reason: string; version: number }) =>
      adminApi.actOnPhysicalOrder(id, v.action, {
        reason: v.reason,
        expectedVersion: v.version,
      }),
    onSuccess: (d) => {
      queryClient.setQueryData(queryKeys.physicalOrder(id), d);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'physical-orders', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (detail.isLoading) return <LoadingRows testId="physical-order-loading" />;
  if (detail.error || !detail.data) {
    return (
      <ErrorState
        error={detail.error}
        onRetry={() => void detail.refetch()}
        testId="physical-order-error"
      />
    );
  }
  const o = detail.data;
  const f = o.fulfilment;
  const row = (label: string, value: string, testId?: string) => (
    <div key={label} className="flex justify-between gap-4 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right text-text" data-testid={testId}>
        {value}
      </dd>
    </div>
  );

  return (
    <div className="flex flex-col gap-6" data-testid="physical-order-detail">
      <Link to="/physical-orders" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Physical orders
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text" data-testid="physical-order-number">
              {o.number}
            </h1>
            <StageBadge stage={o.stage} testId="physical-order-stage" />
            {o.needsNexa ? <Badge variant="warning">Needs a decision</Badge> : null}
          </div>
          <p className="text-sm text-text-muted">
            {o.id} · {o.seller.storeName ?? o.seller.name} · {o.buyer.firstName ?? 'Buyer'}
          </p>
        </div>
        <div className="flex gap-2">
          {(Object.keys(ACT) as Act[])
            .filter((a) => (a === 'refund' ? o.can.refund : o.can.forceConfirm))
            .map((a) => (
              <Button
                key={a}
                variant={ACT[a].destructive ? 'destructive' : 'secondary'}
                onClick={() => setActing(a)}
                data-testid={`physical-order-${a}`}>
                {ACT[a].label}
              </Button>
            ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Order</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Total', formatKobo(o.total.amountKobo), 'physical-order-total')}
            {row('Money', o.release.label, 'physical-order-release')}
            {row('Delivery', o.delivery.label)}
            {row('Courier', f.courier ? `${f.courier.name} · ${f.courier.service}` : '—')}
            {row('Tracking number', f.trackingNumber ?? '—')}
            {row('Rider', f.rider ? f.rider.name : '—')}
            {row('Sent', formatDateTime(f.dispatchedAt))}
            {row('Delivered', formatDateTime(f.deliveredAt))}
            {row('Auto-confirms', formatDateTime(f.autoConfirmAt))}
          </dl>
        </Card>
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-medium text-text">What happened</h2>
            <Link
              to={`/audit-log?targetType=order&targetId=${encodeURIComponent(o.id)}`}
              className="text-sm text-accent"
              data-testid="physical-order-audit-link">
              See the audit log
            </Link>
          </div>
          <ol className="flex flex-col gap-2 text-sm" data-testid="physical-order-timeline">
            {o.timeline.map((e) => (
              <li key={e.id} className="flex justify-between gap-3">
                <span className="text-text">
                  {words(e.type)}
                  {e.note ? <span className="block text-text-muted">{e.note}</span> : null}
                </span>
                <span className="shrink-0 text-text-muted">
                  {formatDateTime(e.at)} · {words(String(e.actor))}
                </span>
              </li>
            ))}
          </ol>
        </Card>
        {o.problem ? (
          <Card data-testid="physical-order-problem">
            <h2 className="mb-2 font-medium text-text">Problem reported</h2>
            <dl className="divide-y divide-border text-sm">
              {row('Kind', words(o.problem.kind))}
              {row('Status', o.problem.status === 'open' ? 'Open' : 'Resolved')}
              {row('Reported', formatDateTime(o.problem.createdAt))}
            </dl>
            {o.problem.note ? (
              <p className="mt-2 text-sm text-text-muted">{o.problem.note}</p>
            ) : null}
          </Card>
        ) : null}
        {o.return ? (
          <Card data-testid="physical-order-return">
            <h2 className="mb-2 font-medium text-text">Return</h2>
            <dl className="divide-y divide-border text-sm">
              {row('Status', RETURN[o.return.status], 'physical-order-return-status')}
              {row('Reason', words(o.return.reason))}
              {row('Asked', formatDateTime(o.return.createdAt))}
              {row('Seller declined because', o.return.declineReason ?? '—')}
              {row('Refund', o.return.refund ? formatKobo(o.return.refund.amountKobo) : '—')}
            </dl>
            {o.return.note ? <p className="mt-2 text-sm text-text-muted">{o.return.note}</p> : null}
            {o.return.photos.length ? (
              <div className="mt-3 flex gap-2">
                {o.return.photos.map((p) => (
                  <img
                    key={p.id}
                    src={p.url}
                    alt="Return photo"
                    className="h-20 w-20 rounded object-cover"
                    referrerPolicy="no-referrer"
                  />
                ))}
              </div>
            ) : null}
          </Card>
        ) : null}
      </div>

      {acting ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && setActing(null)}
          title={ACT[acting].title}
          description={ACT[acting].body}
          confirmLabel={ACT[acting].label}
          destructive={ACT[acting].destructive}
          typedConfirmation={acting === 'refund' ? o.number : undefined}
          testId={`physical-order-${acting}-dialog`}
          onConfirm={(reason) => act.mutateAsync({ action: acting, reason, version: o.version })}
          onStale={() => void detail.refetch()}>
          <p className="text-sm text-text-muted">Both sides see our decision, never your reason.</p>
        </ReasonDialog>
      ) : null}
    </div>
  );
}
