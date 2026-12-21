import type {
  AdminReport,
  AdminReportsQuery,
  AdminReportStatus,
  ReportAction,
} from '@nexa/api-contract';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ProductInventory } from '@/components/ProductInventory';
import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { StatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';
import { useExport } from '@/lib/use-export';

const PAGE_SIZE = 25;
const FILTERS = ['status', 'kind', 'reason', 'sort'] as const;

const STATUS_LABEL: Record<AdminReportStatus, string> = {
  open: 'Open',
  sent_to_moderation: 'In moderation',
  actioned: 'Action taken',
  dismissed: 'Dismissed',
};

const REASON_LABEL: Record<AdminReport['reason'], string> = {
  not_as_described: 'Not as described',
  broken: 'Broken or won’t open',
  copied: 'Copied work',
  offensive: 'Offensive',
  other: 'Other',
  spam: 'Spam',
  scam: 'Scam',
  harassment: 'Harassment',
  inappropriate: 'Inappropriate',
  counterfeit: 'Counterfeit',
  copied_photos: 'Copied photos',
};

const ACTIONS: Record<
  ReportAction,
  { label: string; title: string; body: string; destructive: boolean }
> = {
  dismiss: {
    label: 'Dismiss',
    title: 'Dismiss this report',
    body: 'Nothing changes for the seller. The reporter sees it as resolved.',
    destructive: false,
  },
  send_to_moderation: {
    label: 'Send to moderation',
    title: 'Send the listing to moderation',
    body: 'It stays on sale while a moderator looks at it.',
    destructive: false,
  },
  unpublish_product: {
    label: 'Unpublish listing',
    title: 'Unpublish this listing',
    body: 'It is taken off sale now. The seller is told it was taken down after a report.',
    destructive: true,
  },
  restrict_user: {
    label: 'Restrict user',
    title: 'Restrict the reported user',
    body: 'They can still sign in and buy, but can’t publish or upload until reinstated.',
    destructive: true,
  },
  remove_content: {
    label: 'Remove it',
    title: 'Remove this post or message',
    body: 'Members stop seeing it now. The creator sees that we removed it, never your reason.',
    destructive: true,
  },
  remove_listing: {
    label: 'Remove and strike',
    title: 'Remove this listing and record a strike',
    body: 'The listing comes down for good and the seller gets a strike. They see that we removed it, never your reason.',
    destructive: true,
  },
};

const KIND_LABEL: Record<AdminReport['kind'], string> = {
  product: 'Product',
  chat: 'Chat',
  membership: 'Members’ post or broadcast',
};

const statusVariant = (s: AdminReportStatus) =>
  s === 'open' ? 'warning' : s === 'actioned' ? 'error' : s === 'dismissed' ? 'neutral' : 'outline';

const h = createColumnHelper<typeof tableKitFeatures, AdminReport>();
const columns = [
  h.accessor((r) => r.target.label, {
    id: 'target',
    header: 'Reported',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.target.label}</span>
        <span className="text-xs text-text-muted">
          {KIND_LABEL[row.original.kind]}
          {row.original.otherOpenReports
            ? ` · ${row.original.otherOpenReports} more open report${row.original.otherOpenReports === 1 ? '' : 's'}`
            : ''}
        </span>
      </div>
    ),
  }),
  h.accessor('reason', { header: 'Reason', cell: ({ getValue }) => REASON_LABEL[getValue()] }),
  h.accessor((r) => r.reporter.name, { id: 'reporter', header: 'Reporter' }),
  h.accessor((r) => r.reportedUser?.name ?? '—', { id: 'reported_user', header: 'Reported user' }),
  h.accessor('status', {
    header: 'Status',
    cell: ({ getValue }) => (
      <Badge variant={statusVariant(getValue())}>{STATUS_LABEL[getValue()]}</Badge>
    ),
  }),
  h.accessor('createdAt', {
    id: 'created',
    header: 'Reported',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];

/** Reports from buyers (products), chat, and members' posts and broadcasts (R3). Oldest open ones first. */
export function ReportsPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const exporter = useExport();
  const query: AdminReportsQuery = {
    status: (url.values.status || 'open') as AdminReportsQuery['status'],
    kind: (url.values.kind || undefined) as AdminReportsQuery['kind'],
    reason: (url.values.reason || undefined) as AdminReportsQuery['reason'],
    sort: (url.values.sort || undefined) as AdminReportsQuery['sort'],
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.reports(query),
    queryFn: ({ signal }) => adminApi.listReports(query, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Reports"
        description="What buyers and chat users reported. Phone numbers and emails in messages are hidden."
      />
      {exporter.error ? (
        <p role="alert" className="text-sm text-error" data-testid="reports-export-error">
          {errorMessage(exporter.error)}
        </p>
      ) : null}
      <DataTable
        testId="reports-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(r) => r.id}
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
        filtered={!!(url.values.kind || url.values.reason)}
        emptyTitle={query.status === 'open' ? 'No open reports' : 'Nothing here yet'}
        onClearFilters={() => url.update({ kind: null, reason: null })}
        onRowClick={(r) => navigate(`/reports/${encodeURIComponent(r.id)}`)}
        exporting={exporter.isPending}
        onExport={() =>
          exporter.mutate({
            table: 'reports',
            filters: Object.fromEntries(
              FILTERS.filter((k) => url.values[k]).map((k) => [k, url.values[k]]),
            ),
            columns: columns.map((c) => c.id!).filter((id) => !url.hiddenColumns.includes(id)),
          })
        }
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="reports-status">Status</Label>
              <Select
                id="reports-status"
                value={url.values.status || 'open'}
                onChange={(e) =>
                  url.update({ status: e.target.value === 'open' ? null : e.target.value })
                }
                data-testid="reports-filter-status">
                {(Object.keys(STATUS_LABEL) as AdminReportStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="reports-kind">Kind</Label>
              <Select
                id="reports-kind"
                value={url.values.kind}
                onChange={(e) => url.update({ kind: e.target.value || null })}
                data-testid="reports-filter-kind">
                <option value="">All</option>
                <option value="product">Products</option>
                <option value="chat">Chat</option>
                <option value="membership">Members’ posts and broadcasts</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="reports-reason">Reason</Label>
              <Select
                id="reports-reason"
                value={url.values.reason}
                onChange={(e) => url.update({ reason: e.target.value || null })}
                data-testid="reports-filter-reason">
                <option value="">All</option>
                {(Object.keys(REASON_LABEL) as AdminReport['reason'][]).map((r) => (
                  <option key={r} value={r}>
                    {REASON_LABEL[r]}
                  </option>
                ))}
              </Select>
            </div>
          </>
        }
      />
    </>
  );
}

export function ReportDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const report = useQuery({
    queryKey: queryKeys.report(id),
    queryFn: () => adminApi.getReport(id),
  });
  const [action, setAction] = useState<ReportAction | null>(null);
  const resolve = useMutation({
    mutationFn: (v: { action: ReportAction; reason: string; version: number }) =>
      adminApi.resolveReport(id, {
        action: v.action,
        reason: v.reason,
        expectedVersion: v.version,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.report(id), updated);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'reports', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'moderation'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (report.isLoading) return <LoadingRows testId="report-loading" />;
  if (report.error || !report.data) {
    return (
      <ErrorState
        error={report.error}
        onRetry={() => void report.refetch()}
        testId="report-error"
      />
    );
  }
  const r = report.data;

  return (
    <div className="flex flex-col gap-6" data-testid="report-detail">
      <Link to="/reports" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Reports
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{r.target.label}</h1>
            <Badge variant={statusVariant(r.status)} data-testid="report-status">
              {STATUS_LABEL[r.status]}
            </Badge>
          </div>
          <p className="text-sm text-text-muted">
            {REASON_LABEL[r.reason]} · reported by {r.reporter.name} on{' '}
            {formatDateTime(r.createdAt)}
            {r.otherOpenReports ? ` · ${r.otherOpenReports} more open on the same thing` : ''}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {(Object.keys(ACTIONS) as ReportAction[])
            .filter((a) => r.can[a])
            .map((a) => (
              <Button
                key={a}
                variant={
                  ACTIONS[a].destructive ? 'destructive' : a === 'dismiss' ? 'secondary' : 'primary'
                }
                onClick={() => setAction(a)}
                data-testid={`report-${a}`}>
                {ACTIONS[a].label}
              </Button>
            ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">What they said</h2>
          <p className="whitespace-pre-wrap text-sm text-text" data-testid="report-detail-text">
            {r.detail ?? 'No details given.'}
          </p>
          {r.message ? (
            <div className="mt-4 flex flex-col gap-1" data-testid="report-message">
              <h3 className="text-sm font-medium text-text">
                {r.target.type === 'post'
                  ? 'Reported post'
                  : r.target.type === 'broadcast'
                    ? 'Reported broadcast message'
                    : 'Reported message'}
              </h3>
              <p className="text-xs text-text-muted">
                {r.message.senderName} · {formatDateTime(r.message.sentAt)}
              </p>
              <blockquote className="rounded-md bg-surface-muted p-3 text-sm text-text">
                {r.message.body}
              </blockquote>
            </div>
          ) : null}
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Who and what</h2>
          <dl className="flex flex-col gap-2 text-sm">
            {r.product ? (
              <div className="flex justify-between">
                <dt className="text-text-muted">Listing</dt>
                <dd className="text-text" data-testid="report-product">
                  {r.product.title} · {r.product.storeName} ({r.product.state.replace('_', ' ')})
                </dd>
              </div>
            ) : null}
            {r.reportedUser ? (
              <div className="flex items-center justify-between">
                <dt className="text-text-muted">Reported user</dt>
                <dd className="flex items-center gap-2">
                  <Link
                    to={`/users/${encodeURIComponent(r.reportedUser.userId)}`}
                    className="text-accent"
                    data-testid="report-user">
                    {r.reportedUser.name}
                  </Link>
                  <StatusBadge status={r.reportedUser.status} />
                </dd>
              </div>
            ) : null}
            <div className="flex justify-between">
              <dt className="text-text-muted">Reporter</dt>
              <dd>
                <Link
                  to={`/users/${encodeURIComponent(r.reporter.userId)}`}
                  className="text-accent">
                  {r.reporter.name}
                </Link>
              </dd>
            </div>
          </dl>
          {r.resolution ? (
            <div className="mt-4 flex flex-col gap-1 text-sm" data-testid="report-resolution">
              <h3 className="font-medium text-text">Resolution</h3>
              <p className="text-text-muted">
                {ACTIONS[r.resolution.action].label} · {formatDateTime(r.resolution.at)} ·{' '}
                {r.resolution.by.name} ({ROLE_LABEL[r.resolution.by.role]})
              </p>
              <p className="text-text">Reason: {r.resolution.reason}</p>
            </div>
          ) : null}
        </Card>
      </div>
      {r.product ? <ProductInventory productId={r.product.id} /> : null}

      {action ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setAction(null)}
          title={ACTIONS[action].title}
          description={ACTIONS[action].body}
          confirmLabel={ACTIONS[action].label}
          destructive={ACTIONS[action].destructive}
          testId={`report-${action}-dialog`}
          onConfirm={(reason) => resolve.mutateAsync({ action, reason, version: r.version })}
          onStale={() => void report.refetch()}
        />
      ) : null}
    </div>
  );
}
