import type { AdminEarner, AdminEarnerOrder, EarnerLevelKey } from '@nexa/api-contract';
import { EARNER_LEVELS } from '@nexa/api-contract';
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
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';

/**
 * R12 Earner levels: look at a seller's level, volume, orders and level history. Levels come
 * from completed sales, so there is no "set level": the only change is a fraud reset (finance,
 * super-admin), which leaves chosen orders out and lets the server work the level out again.
 */

const PAGE_SIZE = 25;
const FILTERS = ['level', 'linked', 'q'] as const;

const h = createColumnHelper<typeof tableKitFeatures, AdminEarner>();
const columns = [
  h.accessor('name', {
    header: 'Seller',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.name}</span>
        <span className="text-xs text-text-muted">{row.original.storeName ?? '—'}</span>
      </div>
    ),
  }),
  h.accessor((e) => e.level?.name ?? 'No level', { id: 'level', header: 'Level' }),
  h.accessor('volume', {
    header: 'Completed sales',
    cell: ({ getValue }) => (
      <span className="tabular-nums">{formatKobo(getValue().amountKobo)}</span>
    ),
  }),
  h.accessor('linkedOrders', {
    header: 'Linked orders',
    cell: ({ getValue }) =>
      getValue() ? <Badge variant="warning">{getValue()} left out</Badge> : '—',
  }),
];

/** /earners */
export function EarnersPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const v = url.values;
  const query = {
    level: (v.level || undefined) as EarnerLevelKey | undefined,
    linked: v.linked === 'true' ? true : undefined,
    q: v.q || undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.earners(query),
    queryFn: () => adminApi.listEarners(query),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Earner levels"
        description="Levels come from completed sales. Orders between linked accounts are left out automatically."
      />
      <DataTable
        testId="earners-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(e) => e.userId}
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
        filtered={!!(v.level || v.linked || v.q)}
        emptyTitle="No Earners here"
        onClearFilters={() => url.update({ level: null, linked: null, q: null })}
        onRowClick={(e) => navigate(`/earners/${encodeURIComponent(e.userId)}`)}
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="earner-q">Name or store</Label>
              <Input
                id="earner-q"
                value={v.q}
                onChange={(e) => url.update({ q: e.target.value || null })}
                data-testid="earners-filter-q"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="earner-level">Level</Label>
              <Select
                id="earner-level"
                value={v.level}
                onChange={(e) => url.update({ level: e.target.value || null })}
                data-testid="earners-filter-level">
                <option value="">All</option>
                {EARNER_LEVELS.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="earner-linked">Linked orders</Label>
              <Select
                id="earner-linked"
                value={v.linked}
                onChange={(e) => url.update({ linked: e.target.value || null })}
                data-testid="earners-filter-linked">
                <option value="">All</option>
                <option value="true">Has linked orders</option>
              </Select>
            </div>
          </>
        }
      />
    </div>
  );
}

const STATE: Record<
  AdminEarnerOrder['state'],
  { label: string; variant: 'success' | 'neutral' | 'warning' | 'error' }
> = {
  counted: { label: 'Counts', variant: 'success' },
  refunded: { label: 'Refunded', variant: 'neutral' },
  linked: { label: 'Linked accounts', variant: 'warning' },
  excluded: { label: 'Left out by Nexa', variant: 'error' },
};
const SIGNAL: Record<string, string> = {
  same_account: 'same account',
  shared_phone: 'same phone number',
  shared_device: 'same device',
  shared_bank: 'same bank account',
};

/** /earners/:id */
export function EarnerDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: queryKeys.earner(id),
    queryFn: () => adminApi.getEarner(id),
  });
  const [chosen, setChosen] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const reset = useMutation({
    mutationFn: (v: { reason: string; version: number }) =>
      adminApi.fraudResetEarner(id, {
        reason: v.reason,
        expectedVersion: v.version,
        excludeOrderIds: chosen,
      }),
    onSuccess: (d) => {
      setChosen([]);
      queryClient.setQueryData(queryKeys.earner(id), d);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'earners', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (detail.isLoading) return <LoadingRows testId="earner-loading" />;
  if (detail.error || !detail.data) {
    return (
      <ErrorState
        error={detail.error}
        onRetry={() => void detail.refetch()}
        testId="earner-error"
      />
    );
  }
  const e = detail.data;

  return (
    <div className="flex flex-col gap-6" data-testid="earner-detail">
      <Link to="/earners" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Earner levels
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{e.name}</h1>
            <Badge variant="outline" data-testid="earner-level">
              {e.level?.name ?? 'No level'}
            </Badge>
          </div>
          <p className="text-sm text-text-muted">
            {e.storeName ?? '—'} ·{' '}
            <span data-testid="earner-volume">{formatKobo(e.volume.amountKobo)}</span> in completed
            sales
          </p>
        </div>
        {e.canReset ? (
          <Button
            variant="destructive"
            disabled={!chosen.length}
            onClick={() => setAsking(true)}
            data-testid="earner-reset">
            Fraud reset ({chosen.length})
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Card className="col-span-2">
          <h2 className="font-medium text-text">Completed orders</h2>
          <p className="mb-3 text-sm text-text-muted">
            {e.canReset
              ? 'Tick the orders that were faked, then use Fraud reset. They stop counting for good.'
              : 'The newest 50. Only finance and super-admins can leave orders out.'}
          </p>
          <table className="w-full text-sm" data-testid="earner-orders">
            <thead>
              <tr className="text-left text-text-muted">
                {e.canReset ? <th className="w-8 py-1 font-normal" aria-label="Leave out" /> : null}
                <th className="py-1 pr-3 font-normal">Order</th>
                <th className="py-1 pr-3 font-normal">Amount</th>
                <th className="py-1 pr-3 font-normal">Completed</th>
                <th className="py-1 pr-3 font-normal">Counts?</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {e.orders.map((o) => (
                <tr key={o.orderId} data-testid={`earner-order-${o.orderId}`}>
                  {e.canReset ? (
                    <td className="py-2">
                      {o.state === 'counted' ? (
                        <input
                          type="checkbox"
                          aria-label={`Leave out ${o.orderId}`}
                          checked={chosen.includes(o.orderId)}
                          onChange={(ev) =>
                            setChosen((c) =>
                              ev.target.checked
                                ? [...c, o.orderId]
                                : c.filter((x) => x !== o.orderId),
                            )
                          }
                          data-testid={`earner-pick-${o.orderId}`}
                        />
                      ) : null}
                    </td>
                  ) : null}
                  <td className="py-2 pr-3 text-text">{o.orderId}</td>
                  <td className="py-2 pr-3 tabular-nums text-text">
                    {formatKobo(o.amount.amountKobo)}
                  </td>
                  <td className="py-2 pr-3 text-text-muted">{formatDateTime(o.completedAt)}</td>
                  <td className="py-2 pr-3">
                    <Badge variant={STATE[o.state].variant}>{STATE[o.state].label}</Badge>
                    {o.signals.length ? (
                      <span className="block text-xs text-text-muted">
                        {o.signals.map((s) => SIGNAL[s] ?? s).join(', ')}
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-medium text-text">Level history</h2>
            <Link
              to={`/audit-log?targetType=earner&targetId=${encodeURIComponent(e.userId)}`}
              className="text-sm text-accent">
              See the audit log
            </Link>
          </div>
          <ol className="flex flex-col gap-2 text-sm" data-testid="earner-events">
            {e.events.map((ev) => (
              <li key={ev.id} className="flex justify-between gap-3">
                <span className="text-text">
                  {ev.kind === 'reset'
                    ? 'Fraud reset to '
                    : ev.kind === 'restored'
                      ? 'Back to '
                      : ''}
                  {ev.level?.name ?? 'no level'}
                </span>
                <span className="shrink-0 text-text-muted">{formatDateTime(ev.at)}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {asking ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && setAsking(false)}
          title={`Fraud reset for ${e.name}`}
          description="The ticked orders stop counting for good and the level is worked out again from what’s left. This can’t be undone. Money isn’t touched."
          confirmLabel="Reset level"
          destructive
          typedConfirmation={e.storeName ?? e.name}
          testId="earner-reset-dialog"
          onConfirm={(reason) => reset.mutateAsync({ reason, version: e.version })}
          onStale={() => void detail.refetch()}>
          <p className="text-sm text-text-muted">
            The seller sees that Nexa reviewed their sales, never your reason.
          </p>
        </ReasonDialog>
      ) : null}
    </div>
  );
}
