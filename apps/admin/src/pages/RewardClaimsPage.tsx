import type { AdminRewardClaim, AdminRewardStock, RewardClaimStatus } from '@nexa/api-contract';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { useState } from 'react';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { CLAIM_LABEL } from '@/lib/challenge-labels';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 25;
const VARIANT: Record<RewardClaimStatus, 'outline' | 'warning' | 'neutral' | 'success'> = {
  to_claim: 'outline',
  claimed: 'warning',
  address_confirmed: 'warning',
  shipped: 'neutral',
  delivered: 'success',
};

type Step = 'confirm-address' | 'ship' | 'deliver';
const STEP: Record<Step, { button: string; title: string; description: string }> = {
  'confirm-address': {
    button: 'Confirm address',
    title: 'Confirm the address',
    description: 'You checked it is complete and we can deliver there.',
  },
  ship: {
    button: 'Mark shipped',
    title: 'Mark it shipped',
    description: 'The seller is told at once and sees your tracking note.',
  },
  deliver: {
    button: 'Mark delivered',
    title: 'Mark it delivered',
    description: 'It has arrived. This closes the claim.',
  },
};
const nextStep = (c: AdminRewardClaim): Step | null =>
  c.can.confirmAddress ? 'confirm-address' : c.can.ship ? 'ship' : c.can.deliver ? 'deliver' : null;

const h = createColumnHelper<typeof tableKitFeatures, AdminRewardClaim>();

/** /reward-claims (R12): the hoodie queue, done by hand, one step at a time. */
export function RewardClaimsPage() {
  const url = useUrlState(['status'] as const);
  const queryClient = useQueryClient();
  const [doing, setDoing] = useState<{ claim: AdminRewardClaim; step: Step } | null>(null);
  const query = {
    status: (url.values.status || undefined) as RewardClaimStatus | undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.rewardClaims(query),
    queryFn: ({ signal }) => adminApi.listRewardClaims(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const act = useMutation({
    mutationFn: (v: { claim: AdminRewardClaim; step: Step; reason: string; note: string }) =>
      adminApi.actOnRewardClaim(v.claim.id, v.step, {
        reason: v.reason,
        expectedVersion: v.claim.version,
        trackingNote: v.step === 'ship' ? v.note : undefined,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'reward-claims'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'challenges'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  const columns = [
    h.accessor('name', {
      header: 'Winner',
      enableHiding: false,
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="font-medium">{row.original.name}</span>
          <span className="text-xs text-text-muted">{row.original.challengeName}</span>
        </div>
      ),
    }),
    h.accessor('title', { header: 'Reward' }),
    h.accessor((c) => c.size ?? '—', { id: 'size', header: 'Size' }),
    h.accessor('status', {
      header: 'Status',
      cell: ({ row }) => {
        const at = row.original.steps.find((s) => s.key === row.original.status)?.at;
        return (
          <span className="flex flex-col items-start gap-1">
            <Badge
              variant={VARIANT[row.original.status]}
              data-testid={`claim-status-${row.original.id}`}>
              {CLAIM_LABEL[row.original.status]}
            </Badge>
            {at ? <span className="text-xs text-text-muted">{formatDateTime(at)}</span> : null}
          </span>
        );
      },
    }),
    h.display({
      id: 'address',
      header: 'Send to',
      cell: ({ row }) =>
        row.original.address ? (
          <span className="flex flex-col text-sm">
            <span>{row.original.address.name}</span>
            <span className="text-xs text-text-muted">{row.original.address.summary}</span>
            <span className="text-xs text-text-muted">{row.original.address.phone}</span>
          </span>
        ) : (
          '—'
        ),
    }),
    h.accessor((c) => c.trackingNote ?? '—', { id: 'tracking', header: 'Tracking note' }),
    h.display({
      id: 'actions',
      header: '',
      cell: ({ row }) => {
        const step = nextStep(row.original);
        return step ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setDoing({ claim: row.original, step })}
            data-testid={`claim-${step}-${row.original.id}`}>
            {STEP[step].button}
          </Button>
        ) : null;
      },
    }),
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Reward claims"
        description="Hoodies won in challenges. Check the address, send it, then mark it delivered. The seller follows each step in the app."
      />
      <Stock />
      <DataTable
        testId="claims-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(c) => c.id}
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
        filtered={!!url.values.status}
        emptyTitle="No rewards won yet"
        onClearFilters={() => url.update({ status: null })}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="claims-status">Status</Label>
            <Select
              id="claims-status"
              value={url.values.status}
              onChange={(e) => url.update({ status: e.target.value || null })}
              data-testid="claims-filter-status">
              <option value="">All</option>
              {Object.entries(CLAIM_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      {doing ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setDoing(null)}
          title={`${STEP[doing.step].title}: ${doing.claim.name}`}
          description={STEP[doing.step].description}
          confirmLabel={STEP[doing.step].button}
          note={
            doing.step === 'ship'
              ? {
                  label: 'Tracking note (the seller sees it)',
                  placeholder: 'Courier and tracking number, or who is bringing it',
                  min: 3,
                  max: 200,
                }
              : undefined
          }
          testId={`claim-${doing.step}-dialog`}
          onConfirm={(reason, note) => act.mutateAsync({ ...doing, reason, note })}
          onStale={() => void list.refetch()}>
          {doing.claim.address ? (
            <p className="rounded-md bg-surface-muted p-3 text-sm text-text">
              Size {doing.claim.size} · {doing.claim.address.name}
              <br />
              {doing.claim.address.summary}
              {doing.claim.address.landmark ? ` (${doing.claim.address.landmark})` : ''}
            </p>
          ) : null}
        </ReasonDialog>
      ) : null}
    </div>
  );
}

function Stock() {
  const me = useMe().data;
  const queryClient = useQueryClient();
  const stock = useQuery({
    queryKey: queryKeys.rewardStock,
    queryFn: () => adminApi.getRewardStock(),
  });
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const save = useMutation({
    mutationFn: (v: { reason: string; stock: AdminRewardStock; draft: Record<string, string> }) =>
      adminApi.updateRewardStock({
        items: v.stock.items.map((i) => ({ size: i.size, stock: Number(v.draft[i.size]) })),
        reason: v.reason,
        expectedVersion: v.stock.version,
      }),
    onSuccess: (s) => {
      queryClient.setQueryData(queryKeys.rewardStock, s);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });
  if (stock.isLoading) return <LoadingRows rows={1} testId="stock-loading" />;
  if (!stock.data) {
    return (
      <ErrorState error={stock.error} onRetry={() => void stock.refetch()} testId="stock-error" />
    );
  }
  const s = stock.data;
  return (
    <Card data-testid="reward-stock">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-medium text-text">Hoodies in stock</h2>
        {hasPermission(me, 'rewards.act') ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              setDraft(Object.fromEntries(s.items.map((i) => [i.size, String(i.stock)])))
            }
            data-testid="stock-edit">
            Update stock
          </Button>
        ) : null}
      </div>
      <dl className="mt-3 grid grid-cols-5 gap-3">
        {s.items.map((i) => (
          <div key={i.size} className="rounded-md bg-surface-muted p-3">
            <dt className="text-sm text-text-muted">{i.size}</dt>
            <dd
              className="text-xl font-semibold tabular-nums text-text"
              data-testid={`stock-${i.size}`}>
              {i.stock}
            </dd>
            {i.stock === 0 ? <Badge variant="warning">Out of stock</Badge> : null}
          </div>
        ))}
      </dl>
      {draft ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setDraft(null)}
          title="Update hoodie stock"
          description="Claims already take one off. Set what is on the shelf now. A size at 0 can’t be picked."
          confirmLabel="Save stock"
          testId="stock-dialog"
          onConfirm={(reason) => save.mutateAsync({ reason, stock: s, draft })}
          onStale={() => void stock.refetch()}>
          <div className="grid grid-cols-5 gap-3">
            {s.items.map((i) => (
              <div key={i.size} className="flex flex-col gap-1">
                <Label htmlFor={`stock-input-${i.size}`}>{i.size}</Label>
                <Input
                  id={`stock-input-${i.size}`}
                  inputMode="numeric"
                  value={draft[i.size]}
                  onChange={(e) => setDraft({ ...draft, [i.size]: e.target.value })}
                  data-testid={`stock-input-${i.size}`}
                />
              </div>
            ))}
          </div>
        </ReasonDialog>
      ) : null}
    </Card>
  );
}
