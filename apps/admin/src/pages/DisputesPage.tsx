import type {
  AdminDispute,
  AdminDisputeSummary,
  AdminDisputesQuery,
  AdminDisputeNoteCreate,
} from '@nexa/api-contract';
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
import { Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';
import { useExport } from '@/lib/use-export';

const PAGE_SIZE = 25;
const FILTERS = ['status', 'kind', 'overdue', 'sort'] as const;

/** Status words come straight from the server's status (no rules here). */
const words = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

function DisputeStatus({ d }: { d: Pick<AdminDisputeSummary, 'status' | 'open'> }) {
  return (
    <Badge
      variant={d.status === 'escalated' ? 'warning' : d.open ? 'outline' : 'neutral'}
      data-testid="dispute-status">
      {words(d.status)}
    </Badge>
  );
}

const h = createColumnHelper<typeof tableKitFeatures, AdminDisputeSummary>();
const columns = [
  h.accessor('itemTitle', {
    id: 'item',
    header: 'Order',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.itemTitle}</span>
        <span className="text-xs text-text-muted">
          {row.original.orderId} ·{' '}
          {row.original.kind === 'chargeback' ? 'Chargeback' : 'Refund request'}
        </span>
      </div>
    ),
  }),
  h.accessor('status', { header: 'Status', cell: ({ row }) => <DisputeStatus d={row.original} /> }),
  h.accessor((d) => formatKobo(d.price.amountKobo), { id: 'price', header: 'Price' }),
  h.accessor((d) => d.buyer.firstName, { id: 'buyer', header: 'Buyer' }),
  h.accessor((d) => d.seller.storeName, { id: 'store', header: 'Store' }),
  h.accessor('sellerOverdue', {
    id: 'overdue',
    header: 'Seller late',
    cell: ({ getValue }) => (getValue() ? <Badge variant="error">Late</Badge> : '—'),
  }),
  h.accessor('createdAt', {
    id: 'created',
    header: 'Opened',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
  h.accessor('lastEventAt', {
    id: 'last_event',
    header: 'Last update',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];

/** Refund requests and chargebacks. Escalated cases are Nexa's to decide. */
export function DisputesPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const exporter = useExport();
  const query: AdminDisputesQuery = {
    status: (url.values.status || 'escalated') as AdminDisputesQuery['status'],
    kind: (url.values.kind || undefined) as AdminDisputesQuery['kind'],
    overdue: url.values.overdue === 'true' ? true : undefined,
    sort: (url.values.sort || undefined) as AdminDisputesQuery['sort'],
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.disputes(query),
    queryFn: ({ signal }) => adminApi.listDisputes(query, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Disputes"
        description="A dispute is an order timeline with notes, not a chat. The server decides the refund amount and every outcome."
      />
      {exporter.error ? (
        <p role="alert" className="text-sm text-error" data-testid="disputes-export-error">
          {errorMessage(exporter.error)}
        </p>
      ) : null}
      <DataTable
        testId="disputes-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(d) => d.id}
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
        sortable={{ created: 'created' }}
        sort={url.values.sort || 'created'}
        onSort={(sort) => url.update({ sort })}
        hiddenColumns={url.hiddenColumns}
        onHiddenColumnsChange={url.setHiddenColumns}
        filtered={!!(url.values.kind || url.values.overdue)}
        emptyTitle={query.status === 'escalated' ? 'Nothing escalated' : 'No disputes here'}
        onClearFilters={() => url.update({ kind: null, overdue: null })}
        onRowClick={(d) => navigate(`/disputes/${encodeURIComponent(d.id)}`)}
        exporting={exporter.isPending}
        onExport={() =>
          exporter.mutate({
            table: 'disputes',
            filters: Object.fromEntries(
              FILTERS.filter((k) => url.values[k]).map((k) => [k, url.values[k]]),
            ),
            columns: columns.map((c) => c.id!).filter((id) => !url.hiddenColumns.includes(id)),
          })
        }
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="disputes-status">Status</Label>
              <Select
                id="disputes-status"
                value={url.values.status || 'escalated'}
                onChange={(e) =>
                  url.update({ status: e.target.value === 'escalated' ? null : e.target.value })
                }
                data-testid="disputes-filter-status">
                <option value="escalated">Escalated (Nexa decides)</option>
                <option value="open">Open (waiting for buyer or seller)</option>
                <option value="closed">Closed</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="disputes-kind">Kind</Label>
              <Select
                id="disputes-kind"
                value={url.values.kind}
                onChange={(e) => url.update({ kind: e.target.value || null })}
                data-testid="disputes-filter-kind">
                <option value="">All</option>
                <option value="request">Refund requests</option>
                <option value="chargeback">Chargebacks</option>
              </Select>
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-text">
              <input
                type="checkbox"
                checked={url.values.overdue === 'true'}
                onChange={(e) => url.update({ overdue: e.target.checked ? 'true' : null })}
                data-testid="disputes-filter-overdue"
              />
              Seller late only
            </label>
          </>
        }
      />
    </>
  );
}

function NoteForm({
  dispute,
  onSaved,
}: {
  dispute: AdminDispute;
  onSaved: (d: AdminDispute) => void;
}) {
  const [note, setNote] = useState('');
  const [visibility, setVisibility] = useState<AdminDisputeNoteCreate['visibility']>('internal');
  const add = useMutation({
    mutationFn: () => adminApi.addDisputeNote(dispute.id, { note: note.trim(), visibility }),
    onSuccess: (d) => {
      setNote('');
      onSaved(d);
    },
  });
  return (
    <form
      className="flex flex-col gap-2"
      data-testid="dispute-note-form"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate();
      }}>
      <Label htmlFor="dispute-note">Add a note (it also goes in the audit log)</Label>
      <Textarea
        id="dispute-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        data-testid="dispute-note"
      />
      <div className="flex items-center justify-between gap-2">
        <Select
          className="w-64"
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as AdminDisputeNoteCreate['visibility'])}
          aria-label="Who sees the note"
          data-testid="dispute-note-visibility">
          <option value="internal">Admins only</option>
          <option value="timeline">Buyer and seller (on the timeline)</option>
        </Select>
        <Button type="submit" disabled={add.isPending} data-testid="dispute-note-submit">
          {add.isPending ? 'Saving…' : 'Add note'}
        </Button>
      </div>
      {add.error ? (
        <p role="alert" className="text-sm text-error" data-testid="dispute-note-error">
          {errorMessage(add.error)}
        </p>
      ) : null}
    </form>
  );
}

/** A case about tickets (R15): what the phones at the door recorded. */
function DisputeEvent({ event: e }: { event: NonNullable<AdminDispute['event']> }) {
  return (
    <Card className="col-span-2" data-testid="dispute-event">
      <h2 className="mb-1 font-medium text-text">At the door</h2>
      <p className="mb-3 text-sm text-text-muted">
        {e.title} · {e.whenLabel} · {e.stateLabel} · {e.checkInLabel}
      </p>
      <ul className="divide-y divide-border text-sm">
        {e.tickets.map((t) => (
          <li key={t.code} className="flex justify-between gap-4 py-2">
            <span className="text-text">
              {t.name} <span className="text-text-muted">· {t.code}</span>
              <span className="block text-xs text-text-muted">{t.stateLabel}</span>
            </span>
            <span className="text-right text-text">
              {t.scans.length
                ? t.scans.map((s, i) => (
                    <span key={i} className="block">
                      {s}
                    </span>
                  ))
                : 'Never scanned'}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function DisputeDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const dispute = useQuery({
    queryKey: queryKeys.dispute(id),
    queryFn: () => adminApi.getDispute(id),
  });
  const [outcome, setOutcome] = useState<'refund' | 'no_refund' | null>(null);
  const saved = (d: AdminDispute) => {
    queryClient.setQueryData(queryKeys.dispute(id), d);
    void queryClient.invalidateQueries({ queryKey: ['admin', 'disputes', 'list'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
  };
  const decide = useMutation({
    mutationFn: (v: {
      outcome: 'refund' | 'no_refund';
      reason: string;
      note: string;
      version: number;
    }) =>
      adminApi.decideDispute(id, {
        outcome: v.outcome,
        note: v.note,
        reason: v.reason,
        expectedVersion: v.version,
      }),
    onSuccess: saved,
  });

  if (dispute.isLoading) return <LoadingRows testId="dispute-loading" />;
  if (dispute.error || !dispute.data) {
    return (
      <ErrorState
        error={dispute.error}
        onRetry={() => void dispute.refetch()}
        testId="dispute-error"
      />
    );
  }
  const d = dispute.data;

  return (
    <div className="flex flex-col gap-6" data-testid="dispute-detail">
      <Link to="/disputes" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Disputes
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{d.itemTitle}</h1>
            <DisputeStatus d={d} />
            {d.sellerOverdue ? <Badge variant="error">Seller answered late</Badge> : null}
          </div>
          <p className="text-sm text-text-muted">
            {d.kind === 'chargeback' ? 'Chargeback' : 'Refund request'} · {d.orderId} ·{' '}
            {formatKobo(d.price.amountKobo)} · opened {formatDateTime(d.createdAt)}
          </p>
        </div>
        {d.can.decide ? (
          <div className="flex gap-2">
            <Button onClick={() => setOutcome('refund')} data-testid="dispute-refund">
              Refund the buyer
            </Button>
            <Button
              variant="secondary"
              onClick={() => setOutcome('no_refund')}
              data-testid="dispute-no-refund">
              No refund
            </Button>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">The case</h2>
          <dl className="flex flex-col gap-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-text-muted">Buyer</dt>
              <dd>
                <Link to={`/users/${encodeURIComponent(d.buyer.userId)}`} className="text-accent">
                  {d.buyer.firstName}
                </Link>
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-muted">Seller</dt>
              <dd>
                <Link to={`/users/${encodeURIComponent(d.seller.userId)}`} className="text-accent">
                  {d.seller.storeName}
                </Link>
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-muted">Reason</dt>
              <dd className="text-text">{d.reason ? words(d.reason) : '—'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-muted">Seller must answer by</dt>
              <dd className="text-text">{formatDateTime(d.respondBy)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-muted">Usage (measured by the server)</dt>
              <dd className="text-text" data-testid="dispute-usage">
                {d.usage ?? '—'}
              </dd>
            </div>
          </dl>
          {d.details ? <p className="mt-3 text-sm text-text">Buyer: {d.details}</p> : null}
          {d.declineReason ? (
            <p className="mt-2 text-sm text-text">Seller: {d.declineReason}</p>
          ) : null}
          {d.decisionNote ? (
            <p className="mt-2 text-sm text-text" data-testid="dispute-decision-note">
              Decision: {d.decisionNote}
            </p>
          ) : null}
          {d.refund ? (
            <p className="mt-2 text-sm text-text" data-testid="dispute-refund-info">
              Refund: {formatKobo(d.refund.amount.amountKobo)} · {words(d.refund.status)}
              {d.refund.timingNote ? ` · ${d.refund.timingNote}` : ''}
            </p>
          ) : null}
          {d.evidence.length ? (
            <div className="mt-3 flex flex-col gap-1 text-sm">
              <h3 className="font-medium text-text">Evidence</h3>
              {d.evidence.map((e) => (
                <a key={e.id} href={e.url} target="_blank" rel="noreferrer" className="text-accent">
                  {words(String(e.addedBy))} · {e.contentType} · {formatDateTime(e.addedAt)}
                </a>
              ))}
            </div>
          ) : null}
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Timeline</h2>
          <ol className="flex flex-col gap-3" data-testid="dispute-timeline">
            {d.timeline.map((t) => (
              <li key={t.id} className="flex flex-col gap-0.5 text-sm">
                <span className="text-text">
                  {words(t.type)}{' '}
                  <span className="text-text-muted">· {words(String(t.actor))}</span>
                </span>
                <span className="text-xs text-text-muted">{formatDateTime(t.at)}</span>
                {t.note ? <span className="text-text">{t.note}</span> : null}
              </li>
            ))}
          </ol>
        </Card>
        {d.service ? (
          <div className="col-span-2 flex flex-col gap-2">
            <ServiceWork order={d.service} />
            <p className="text-sm text-text-muted" data-testid="dispute-escrow">
              {d.service.money.label}
            </p>
          </div>
        ) : null}
        {d.event ? <DisputeEvent event={d.event} /> : null}
        <Card className="col-span-2">
          <h2 className="mb-2 font-medium text-text">Admin notes</h2>
          {d.internalNotes.length ? (
            <ol className="mb-4 flex flex-col gap-3" data-testid="dispute-internal-notes">
              {d.internalNotes.map((n) => (
                <li key={n.id} className="flex flex-col gap-0.5 text-sm">
                  <span className="text-xs text-text-muted">
                    {formatDateTime(n.at)} · {n.by.name} ({ROLE_LABEL[n.by.role]})
                  </span>
                  <span className="text-text">{n.note}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mb-4 text-sm text-text-muted">No admin notes yet.</p>
          )}
          {d.can.note ? <NoteForm dispute={d} onSaved={saved} /> : null}
        </Card>
      </div>

      {outcome ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setOutcome(null)}
          title={outcome === 'refund' ? 'Refund the buyer' : 'Decide: no refund'}
          description={
            d.service
              ? outcome === 'refund'
                ? 'The buyer gets everything they paid back from escrow, and the order ends.'
                : 'The money in escrow is released to the seller and the order is complete. Buyer and seller see your decision note.'
              : outcome === 'refund'
                ? 'The server refunds the full price, removes the buyer’s access and adjusts the seller’s earnings.'
                : 'The order goes back to normal. Buyer and seller see your decision note.'
          }
          confirmLabel={outcome === 'refund' ? 'Refund' : 'No refund'}
          destructive={outcome === 'refund'}
          typedConfirmation={outcome === 'refund' ? d.orderId : undefined}
          note={{
            label: 'Decision note (buyer and seller see this)',
            placeholder: 'What you found and why.',
            min: 10,
            max: 500,
          }}
          testId={`dispute-${outcome}-dialog`}
          onConfirm={(reason, note) =>
            decide.mutateAsync({ outcome, reason, note, version: d.version })
          }
          onStale={() => void dispute.refetch()}
        />
      ) : null}
    </div>
  );
}
