import type { LeaderboardExclusion } from '@nexa/api-contract';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 25;
const h = createColumnHelper<typeof tableKitFeatures, LeaderboardExclusion>();

/** /leaderboards (R12): sellers Nexa keeps off every leaderboard and challenge result. */
export function LeaderboardExclusionsPage() {
  const url = useUrlState([] as const);
  const me = useMe().data;
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [userId, setUserId] = useState('');
  const [including, setIncluding] = useState<LeaderboardExclusion | null>(null);
  const query = { cursor: url.cursor, limit: PAGE_SIZE };
  const list = useQuery({
    queryKey: queryKeys.leaderboardExclusions(query),
    queryFn: ({ signal }) => adminApi.listLeaderboardExclusions(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'leaderboards'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
  };
  const exclude = useMutation({
    mutationFn: (reason: string) =>
      adminApi.excludeFromLeaderboards({ userId: userId.trim(), reason }),
    onSuccess: refresh,
  });
  const include = useMutation({
    mutationFn: (v: { x: LeaderboardExclusion; reason: string }) =>
      adminApi.includeInLeaderboards(v.x.userId, {
        reason: v.reason,
        expectedVersion: v.x.version,
      }),
    onSuccess: refresh,
  });
  const canEdit = hasPermission(me, 'leaderboards.exclude');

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
    h.accessor('reason', { header: 'Why' }),
    h.accessor((x) => x.by.name, { id: 'by', header: 'Left out by' }),
    h.accessor('at', { header: 'Since', cell: ({ getValue }) => formatDateTime(getValue()) }),
    h.display({
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        canEdit ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setIncluding(row.original)}
            data-testid={`exclusion-remove-${row.original.userId}`}>
            Let back in
          </Button>
        ) : null,
    }),
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Leaderboards"
        description="Sellers left out of every leaderboard and challenge result. Their level and money don’t change, and the ranks close up."
        actions={
          canEdit ? (
            <Button
              onClick={() => {
                setUserId('');
                setAdding(true);
              }}
              data-testid="exclusions-add">
              <Plus aria-hidden className="h-4 w-4" /> Leave a seller out
            </Button>
          ) : null
        }
      />
      <DataTable
        testId="exclusions-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(x) => x.userId}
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
        filtered={false}
        emptyTitle="Nobody is left out"
        onClearFilters={() => undefined}
      />
      {adding ? (
        <ReasonDialog
          open
          onOpenChange={setAdding}
          title="Leave a seller out of leaderboards"
          description="They disappear from every leaderboard at once, past months included."
          confirmLabel="Leave out"
          destructive
          testId="exclusion-dialog"
          onConfirm={(reason) => exclude.mutateAsync(reason)}>
          <div className="flex flex-col gap-2">
            <Label htmlFor="exclusion-user">Seller ID</Label>
            <Input
              id="exclusion-user"
              placeholder="usr_…"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              data-testid="exclusion-user"
            />
          </div>
        </ReasonDialog>
      ) : null}
      {including ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setIncluding(null)}
          title={`Let ${including.name} back in`}
          description="They show on leaderboards again, unless they chose to be hidden."
          confirmLabel="Let back in"
          testId="exclusion-remove-dialog"
          onConfirm={(reason) => include.mutateAsync({ x: including, reason })}
          onStale={() => void list.refetch()}
        />
      ) : null}
    </div>
  );
}
