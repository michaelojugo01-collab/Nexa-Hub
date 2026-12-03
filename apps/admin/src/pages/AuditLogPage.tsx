import type { AuditEntry, AuditLogQuery } from '@nexa/api-contract';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { PageHeader } from '@/components/states';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useUrlState } from '@/lib/url-state';
import { useExport } from '@/lib/use-export';
import { useMe } from '@/lib/use-me';

const PAGE_SIZE = 25;
const FILTERS = ['action', 'targetType', 'targetId', 'from', 'to', 'sort'] as const;

function changes(e: AuditEntry) {
  const keys = new Set([...Object.keys(e.before ?? {}), ...Object.keys(e.after ?? {})]);
  if (keys.size === 0) return '—';
  return [...keys]
    .map(
      (k) =>
        `${k}: ${JSON.stringify(e.before?.[k] ?? null)} → ${JSON.stringify(e.after?.[k] ?? null)}`,
    )
    .join('; ');
}

const h = createColumnHelper<typeof tableKitFeatures, AuditEntry>();
const columns = [
  h.accessor('at', {
    id: 'at',
    header: 'When',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
  h.accessor((e) => e.actor.name, {
    id: 'actor',
    header: 'Who',
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span>{row.original.actor.name}</span>
        <span className="text-xs text-text-muted">{ROLE_LABEL[row.original.actor.role]}</span>
      </div>
    ),
  }),
  h.accessor('action', {
    header: 'Action',
    enableHiding: false,
    cell: ({ getValue }) => <code className="text-xs">{getValue()}</code>,
  }),
  h.accessor((e) => e.target.label, {
    id: 'target',
    header: 'Target',
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span>{row.original.target.label}</span>
        <span className="text-xs text-text-muted">
          {row.original.target.type} · {row.original.target.id}
        </span>
      </div>
    ),
  }),
  h.accessor(changes, { id: 'change', header: 'Before → after' }),
  h.accessor((e) => e.reason ?? '—', { id: 'reason', header: 'Reason' }),
];

export function AuditLogPage() {
  const me = useMe().data;
  const url = useUrlState(FILTERS);
  const exporter = useExport();
  const query: AuditLogQuery = {
    action: url.values.action || undefined,
    targetType: (url.values.targetType || undefined) as AuditLogQuery['targetType'],
    targetId: url.values.targetId || undefined,
    from: url.values.from || undefined,
    to: url.values.to || undefined,
    sort: (url.values.sort || undefined) as AuditLogQuery['sort'],
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const audit = useQuery({
    queryKey: queryKeys.audit(query),
    queryFn: ({ signal }) => adminApi.listAuditLog(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const all = hasPermission(me, 'audit.view_all');
  const filtered = FILTERS.some((k) => k !== 'sort' && url.values[k]);

  return (
    <>
      <PageHeader
        title="Audit log"
        description={
          all
            ? 'Every admin action. Entries can’t be edited or deleted.'
            : 'Your own actions. Super-admins see everyone’s.'
        }
      />
      {exporter.error ? (
        <p role="alert" className="text-sm text-error" data-testid="audit-export-error">
          {errorMessage(exporter.error)}
        </p>
      ) : null}
      <DataTable
        testId="audit-table"
        columns={columns}
        data={audit.data?.data}
        getRowId={(e) => e.id}
        isLoading={audit.isLoading}
        isFetching={audit.isFetching && !audit.isLoading}
        error={audit.error}
        onRetry={() => void audit.refetch()}
        total={audit.data?.total}
        pageNumber={url.pageNumber}
        pageSize={PAGE_SIZE}
        hasNext={!!audit.data?.nextCursor}
        onNext={() => audit.data?.nextCursor && url.nextPage(audit.data.nextCursor)}
        onPrev={url.prevPage}
        sortable={{ at: 'at' }}
        sort={url.values.sort || '-at'}
        onSort={(sort) => url.update({ sort })}
        hiddenColumns={url.hiddenColumns}
        onHiddenColumnsChange={url.setHiddenColumns}
        filtered={filtered}
        emptyTitle="Nothing logged yet"
        emptyBody="Admin actions appear here as they happen."
        onClearFilters={() =>
          url.update({ action: null, targetType: null, targetId: null, from: null, to: null })
        }
        exporting={exporter.isPending}
        onExport={() =>
          exporter.mutate({
            table: 'audit_log',
            filters: Object.fromEntries(
              FILTERS.filter((k) => url.values[k]).map((k) => [k, url.values[k]]),
            ),
            columns: columns.map((c) => c.id!).filter((id) => !url.hiddenColumns.includes(id)),
          })
        }
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="audit-action">Action</Label>
              <Input
                id="audit-action"
                placeholder="e.g. users.suspend"
                value={url.values.action}
                onChange={(e) => url.update({ action: e.target.value || null })}
                data-testid="audit-filter-action"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="audit-target-type">Target</Label>
              <Select
                id="audit-target-type"
                value={url.values.targetType}
                onChange={(e) => url.update({ targetType: e.target.value || null })}
                data-testid="audit-filter-target-type">
                <option value="">All</option>
                <option value="user">Users</option>
                <option value="flag">Flags</option>
                <option value="kill_switch">Kill switches</option>
                <option value="export">Exports</option>
                <option value="admin_session">Sign-ins</option>
              </Select>
            </div>
            {url.values.targetId ? (
              <div className="flex flex-col gap-1">
                <Label htmlFor="audit-target-id">Target id</Label>
                <Input
                  id="audit-target-id"
                  value={url.values.targetId}
                  onChange={(e) => url.update({ targetId: e.target.value || null })}
                  data-testid="audit-filter-target-id"
                />
              </div>
            ) : null}
            <div className="flex flex-col gap-1">
              <Label htmlFor="audit-from">From</Label>
              <Input
                id="audit-from"
                type="date"
                value={url.values.from}
                onChange={(e) => url.update({ from: e.target.value || null })}
                data-testid="audit-filter-from"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="audit-to">To</Label>
              <Input
                id="audit-to"
                type="date"
                value={url.values.to}
                onChange={(e) => url.update({ to: e.target.value || null })}
                data-testid="audit-filter-to"
              />
            </div>
          </>
        }
      />
    </>
  );
}
