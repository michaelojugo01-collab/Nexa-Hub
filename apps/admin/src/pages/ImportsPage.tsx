import type { AdminImport, ImportKind, ImportStatus } from '@nexa/api-contract';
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
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 25;
const FILTERS = ['status', 'kind', 'q'] as const;

const STATUS_LABEL: Record<ImportStatus, string> = {
  ready_for_review: 'Waiting for the seller',
  running: 'Running',
  completed: 'Finished',
  cancelled: 'Cancelled',
  failed: 'Failed',
};
const STATUS_VARIANT: Record<ImportStatus, 'neutral' | 'success' | 'warning' | 'error'> = {
  ready_for_review: 'neutral',
  running: 'warning',
  completed: 'success',
  cancelled: 'neutral',
  failed: 'error',
};
const KIND_LABEL: Record<ImportKind, string> = { products: 'Products', customers: 'Customers' };

function ImportStatusBadge({ status }: { status: ImportStatus }) {
  return (
    <Badge variant={STATUS_VARIANT[status]} data-testid="import-status">
      {STATUS_LABEL[status]}
    </Badge>
  );
}

const h = createColumnHelper<typeof tableKitFeatures, AdminImport>();
const columns = [
  h.accessor((i) => i.store.name, {
    id: 'store',
    header: 'Store',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.store.name}</span>
        <span className="text-xs text-text-muted">@{row.original.store.handle}</span>
      </div>
    ),
  }),
  h.accessor('kind', { header: 'Kind', cell: ({ getValue }) => KIND_LABEL[getValue()] }),
  h.accessor('status', {
    header: 'Status',
    cell: ({ getValue }) => <ImportStatusBadge status={getValue()} />,
  }),
  h.accessor('summary', { header: 'Result' }),
  h.accessor('failures', {
    header: 'Failures',
    cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
  }),
  h.accessor('createdAt', {
    id: 'created',
    header: 'Started',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
  h.accessor('id', { header: 'ID' }),
];

/**
 * R2: sellers' CSV imports, for support. Counts and reasons only: no row contents and never a
 * customer's details. A stuck import can be cancelled with a reason (audited).
 */
export function ImportsPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const v = url.values;
  const query = {
    status: (v.status || undefined) as ImportStatus | undefined,
    kind: (v.kind || undefined) as ImportKind | undefined,
    q: v.q || undefined,
    cursor: url.cursor,
  };
  const list = useQuery({
    queryKey: queryKeys.imports(query),
    queryFn: ({ signal }) => adminApi.listImports(query, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Imports"
        description="Sellers moving from other platforms with a CSV file. You see counts and reasons, never the rows or a customer’s details."
      />
      <DataTable
        testId="imports-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(i) => i.id}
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
        filtered={!!(v.status || v.kind || v.q)}
        emptyTitle="No imports here"
        onClearFilters={() => url.update({ status: null, kind: null, q: null })}
        onRowClick={(i) => navigate(`/imports/${encodeURIComponent(i.id)}`)}
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="imports-status">Status</Label>
              <Select
                id="imports-status"
                value={v.status}
                onChange={(e) => url.update({ status: e.target.value || null })}
                data-testid="imports-filter-status">
                <option value="">All</option>
                {Object.entries(STATUS_LABEL).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="imports-kind">Kind</Label>
              <Select
                id="imports-kind"
                value={v.kind}
                onChange={(e) => url.update({ kind: e.target.value || null })}
                data-testid="imports-filter-kind">
                <option value="">All</option>
                <option value="products">Products</option>
                <option value="customers">Customers</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="imports-q">Store or ID</Label>
              <Input
                id="imports-q"
                defaultValue={v.q}
                placeholder="Store name, @handle or imp_…"
                onBlur={(e) => url.update({ q: e.target.value.trim() || null })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') url.update({ q: e.currentTarget.value.trim() || null });
                }}
                data-testid="imports-filter-q"
              />
            </div>
          </>
        }
      />
    </>
  );
}

export function ImportDetailPage() {
  const { id = '' } = useParams();
  const me = useMe();
  const queryClient = useQueryClient();
  const imp = useQuery({
    queryKey: queryKeys.importOne(id),
    queryFn: () => adminApi.getImport(id),
  });
  const [cancelling, setCancelling] = useState(false);
  const cancel = useMutation({
    mutationFn: (v: { reason: string; version: number }) =>
      adminApi.cancelImport(id, { reason: v.reason, expectedVersion: v.version }),
    onSuccess: (d) => {
      queryClient.setQueryData(queryKeys.importOne(id), d);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'imports', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (imp.isLoading) return <LoadingRows testId="import-loading" />;
  if (imp.error || !imp.data) {
    return (
      <ErrorState error={imp.error} onRetry={() => void imp.refetch()} testId="import-error" />
    );
  }
  const d = imp.data;
  const canCancel = d.canCancel && hasPermission(me.data, 'imports.cancel');
  const row = (label: string, value: string, testId?: string) => (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right text-text" data-testid={testId}>
        {value}
      </dd>
    </div>
  );

  return (
    <div className="flex flex-col gap-6" data-testid="import-detail">
      <Link to="/imports" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Imports
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text" data-testid="import-summary">
              {d.summary}
            </h1>
            <ImportStatusBadge status={d.status} />
          </div>
          <p className="text-sm text-text-muted">
            {d.store.name} · {KIND_LABEL[d.kind]} · {d.id}
          </p>
        </div>
        {canCancel ? (
          <Button
            variant="destructive"
            onClick={() => setCancelling(true)}
            data-testid="import-cancel">
            Cancel import
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Import</h2>
          <dl className="divide-y divide-border text-sm">
            {row('Store', `${d.store.name} (@${d.store.handle})`)}
            {row('File', d.fileName, 'import-file')}
            {row('Source preset', d.source ?? 'None')}
            {row('Started', formatDateTime(d.createdAt))}
            {row('Finished', formatDateTime(d.finishedAt))}
            {row(
              'Progress',
              d.progress ? `${d.progress.done} of ${d.progress.total} rows` : '—',
              'import-progress',
            )}
            {row('Failures', String(d.failures), 'import-failures')}
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Rows</h2>
          <dl className="divide-y divide-border text-sm">
            {row('In the file', String(d.counts.rows))}
            {row('Imported', String(d.counts.imported))}
            {row('Needs attention', String(d.counts.needsAttention))}
            {row('Skipped', String(d.counts.skipped))}
          </dl>
        </Card>
        <Card className="col-span-2">
          <h2 className="mb-2 font-medium text-text">Reasons ({d.reasons.length})</h2>
          {d.reasons.length === 0 ? (
            <p className="text-sm text-text-muted">No row needed a reason.</p>
          ) : (
            <table className="w-full text-sm" data-testid="import-reasons">
              <thead className="text-left text-text-muted">
                <tr>
                  <th className="py-1 font-normal">Reason</th>
                  <th className="py-1 font-normal">Code</th>
                  <th className="py-1 text-right font-normal">Rows</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {d.reasons.map((r) => (
                  <tr key={r.code}>
                    <td className="py-1 text-text">{r.message}</td>
                    <td className="py-1 font-mono text-xs text-text-muted">{r.code}</td>
                    <td className="py-1 text-right tabular-nums text-text">{r.rows}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      {cancelling ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setCancelling(false)}
          title={`Cancel ${d.store.name}’s import`}
          description="The job stops. Drafts already made stay in the seller’s products; the seller sees that the import was cancelled."
          confirmLabel="Cancel import"
          destructive
          testId="import-cancel-dialog"
          onConfirm={(reason) => cancel.mutateAsync({ reason, version: d.version })}
          onStale={() => void imp.refetch()}
        />
      ) : null}
    </div>
  );
}
