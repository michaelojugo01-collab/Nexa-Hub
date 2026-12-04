import type { AdminUserSummary, AdminUsersQuery } from '@nexa/api-contract';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { PageHeader } from '@/components/states';
import { StatusBadge } from '@/components/StatusBadge';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';
import { useExport } from '@/lib/use-export';

const PAGE_SIZE = 25;
const FILTERS = ['q', 'role', 'status', 'joinedFrom', 'joinedTo', 'sort'] as const;

const h = createColumnHelper<typeof tableKitFeatures, AdminUserSummary>();
const columns = [
  h.accessor((u) => u.displayName ?? u.username ?? u.id, {
    id: 'name',
    header: 'Name',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.displayName ?? '—'}</span>
        <span className="text-xs text-text-muted">
          {row.original.username ? `@${row.original.username}` : row.original.id}
        </span>
      </div>
    ),
  }),
  h.accessor((u) => u.phone?.masked ?? '—', { id: 'phone', header: 'Phone' }),
  h.accessor((u) => u.email?.masked ?? '—', { id: 'email', header: 'Email' }),
  h.accessor((u) => (u.roles.includes('seller') ? 'Seller' : 'Buyer'), {
    id: 'roles',
    header: 'Type',
  }),
  h.accessor('status', {
    header: 'Status',
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  }),
  h.accessor((u) => u.store?.slug ?? '—', {
    id: 'store',
    header: 'Store',
    cell: ({ getValue }) => (getValue() === '—' ? '—' : `/${getValue()}`),
  }),
  h.accessor('joinedAt', {
    id: 'joined',
    header: 'Joined',
    cell: ({ getValue }) => formatDate(getValue()),
  }),
  h.accessor('lastActiveAt', {
    id: 'last_active',
    header: 'Last active',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
  h.accessor('ordersCount', { id: 'orders', header: 'Orders' }),
  h.accessor('salesCount', { id: 'sales', header: 'Sales' }),
];

export function UsersPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const [search, setSearch] = useState(url.values.q);
  const exporter = useExport();

  // Debounced search into the URL (back to page 1).
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (search.trim() !== url.values.q) url.update({ q: search.trim() || null });
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const query: AdminUsersQuery = {
    q: url.values.q || undefined,
    role: (url.values.role || undefined) as AdminUsersQuery['role'],
    status: (url.values.status || undefined) as AdminUsersQuery['status'],
    joinedFrom: url.values.joinedFrom || undefined,
    joinedTo: url.values.joinedTo || undefined,
    sort: (url.values.sort || undefined) as AdminUsersQuery['sort'],
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const users = useQuery({
    queryKey: queryKeys.users(query),
    queryFn: ({ signal }) => adminApi.listUsers(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const filtered = FILTERS.some((k) => k !== 'sort' && url.values[k]);

  return (
    <>
      <PageHeader
        title="Users & sellers"
        description="Personal data is masked. Open someone to act on their account."
      />
      {exporter.error ? (
        <p role="alert" className="text-sm text-error" data-testid="users-export-error">
          {errorMessage(exporter.error)}
        </p>
      ) : null}
      <DataTable
        testId="users-table"
        columns={columns}
        data={users.data?.data}
        getRowId={(u) => u.id}
        isLoading={users.isLoading}
        isFetching={users.isFetching && !users.isLoading}
        error={users.error}
        onRetry={() => void users.refetch()}
        total={users.data?.total}
        pageNumber={url.pageNumber}
        pageSize={PAGE_SIZE}
        hasNext={!!users.data?.nextCursor}
        onNext={() => users.data?.nextCursor && url.nextPage(users.data.nextCursor)}
        onPrev={url.prevPage}
        sortable={{ name: 'name', joined: 'joined', last_active: 'last_active' }}
        sort={url.values.sort || '-joined'}
        onSort={(sort) => url.update({ sort })}
        hiddenColumns={url.hiddenColumns}
        onHiddenColumnsChange={url.setHiddenColumns}
        filtered={filtered}
        emptyTitle="No users yet"
        onClearFilters={() => {
          setSearch('');
          url.update({ q: null, role: null, status: null, joinedFrom: null, joinedTo: null });
        }}
        onRowClick={(u) => navigate(`/users/${encodeURIComponent(u.id)}`)}
        exporting={exporter.isPending}
        onExport={() =>
          exporter.mutate({
            table: 'users',
            filters: Object.fromEntries(
              FILTERS.filter((k) => url.values[k]).map((k) => [k, url.values[k]]),
            ),
            columns: columns.map((c) => c.id!).filter((id) => !url.hiddenColumns.includes(id)),
          })
        }
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="users-q">Search</Label>
              <Input
                id="users-q"
                type="search"
                className="w-search"
                placeholder="Name, @username, store, id, phone (last 4)"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                data-testid="users-search"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="users-role">Type</Label>
              <Select
                id="users-role"
                value={url.values.role}
                onChange={(e) => url.update({ role: e.target.value || null })}
                data-testid="users-filter-role">
                <option value="">All</option>
                <option value="buyer">Buyers only</option>
                <option value="seller">Sellers</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="users-status">Status</Label>
              <Select
                id="users-status"
                value={url.values.status}
                onChange={(e) => url.update({ status: e.target.value || null })}
                data-testid="users-filter-status">
                <option value="">All</option>
                <option value="active">Active</option>
                <option value="restricted">Restricted</option>
                <option value="suspended">Suspended</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="users-from">Joined from</Label>
              <Input
                id="users-from"
                type="date"
                value={url.values.joinedFrom}
                onChange={(e) => url.update({ joinedFrom: e.target.value || null })}
                data-testid="users-filter-from"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="users-to">Joined to</Label>
              <Input
                id="users-to"
                type="date"
                value={url.values.joinedTo}
                onChange={(e) => url.update({ joinedTo: e.target.value || null })}
                data-testid="users-filter-to"
              />
            </div>
          </>
        }
      />
    </>
  );
}
