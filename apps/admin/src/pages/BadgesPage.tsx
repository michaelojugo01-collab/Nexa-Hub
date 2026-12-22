import type { AdminBadgeCandidate, BadgeCriteria } from '@nexa/api-contract';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useUrlState } from '@/lib/url-state';
import { useMe } from '@/lib/use-me';

/**
 * R11: the Verified badge. A nightly job checks the criteria and lists candidates; a person
 * approves each one here. "100+ sold" is automatic. Only a super-admin changes the criteria.
 */

const PAGE_SIZE = 25;
const FILTERS = ['status'] as const;
type Status = AdminBadgeCandidate['status'] | 'all';
type Action = 'approve' | 'reject' | 'revoke';

const STATUS: Record<Status, string> = {
  pending: 'Waiting for approval',
  awarded: 'Awarded',
  rejected: 'Rejected',
  revoked: 'Removed',
  all: 'All',
};
const VARIANT = {
  pending: 'warning',
  awarded: 'success',
  rejected: 'neutral',
  revoked: 'error',
} as const;
const ACTIONS: Record<Action, { label: string; body: string }> = {
  approve: { label: 'Approve', body: 'The store shows “Verified seller” everywhere at once.' },
  reject: {
    label: 'Reject',
    body: 'The store doesn’t get the badge. The seller is told, without your reason.',
  },
  revoke: {
    label: 'Remove badge',
    body: 'The badge disappears at once. The seller is told, without your reason.',
  },
};

const h = createColumnHelper<typeof tableKitFeatures, AdminBadgeCandidate>();

export function BadgesPage() {
  const url = useUrlState(FILTERS);
  const me = useMe();
  const queryClient = useQueryClient();
  const canDecide = hasPermission(me.data, 'badges.decide');
  const [decision, setDecision] = useState<{ row: AdminBadgeCandidate; action: Action } | null>(
    null,
  );
  const [running, setRunning] = useState(false);
  const [ran, setRan] = useState<string | null>(null);
  const status = (url.values.status || 'pending') as Status;
  const query = { status, cursor: url.cursor, limit: PAGE_SIZE };
  const list = useQuery({
    queryKey: queryKeys.badges(query),
    queryFn: ({ signal }) => adminApi.listBadgeCandidates(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'badges'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
  };

  const columns = [
    h.accessor('storeName', {
      header: 'Store',
      enableHiding: false,
      cell: ({ row: { original: c } }) => (
        <div className="flex flex-col">
          {c.storeName}
          <Link to={`/users/${c.userId}`} className="text-xs text-text-muted underline">
            @{c.storeSlug}
          </Link>
        </div>
      ),
    }),
    h.accessor('criteria', {
      header: 'Checks',
      cell: ({ row: { original: c } }) => (
        <ul className="flex flex-col gap-1 text-sm">
          {c.criteria.map((x) => (
            <li key={x.code} className="flex items-center gap-2">
              {x.met ? (
                <Check className="h-4 w-4 text-success" aria-label="Met" />
              ) : (
                <X className="h-4 w-4 text-error" aria-label="Not met" />
              )}
              {x.label} <span className="text-xs text-text-muted">{x.progress}</span>
            </li>
          ))}
        </ul>
      ),
    }),
    h.accessor('foundAt', {
      id: 'found',
      header: 'Found',
      cell: ({ getValue }) => formatDateTime(getValue()),
    }),
    h.accessor('status', {
      header: 'Status',
      cell: ({ row: { original: c } }) => (
        <div className="flex flex-col items-start gap-1">
          <Badge variant={VARIANT[c.status]} data-testid={`badge-${c.id}-status`}>
            {STATUS[c.status]}
          </Badge>
          {c.note ? <span className="text-xs text-text-muted">{c.note}</span> : null}
        </div>
      ),
    }),
    h.display({
      id: 'actions',
      header: '',
      enableHiding: false,
      cell: ({ row: { original: c } }) => {
        const offers: Action[] =
          c.status === 'pending' ? ['approve', 'reject'] : c.status === 'awarded' ? ['revoke'] : [];
        return canDecide ? (
          <div className="flex gap-2">
            {offers.map((action) => (
              <Button
                key={action}
                size="sm"
                variant={
                  action === 'approve'
                    ? 'primary'
                    : action === 'revoke'
                      ? 'destructive'
                      : 'secondary'
                }
                onClick={() => setDecision({ row: c, action })}
                data-testid={`badge-${c.id}-${action}`}>
                {ACTIONS[action].label}
              </Button>
            ))}
          </div>
        ) : null;
      },
    }),
  ];

  return (
    <>
      <PageHeader
        title="Badges"
        description="Stores that meet every check for Verified wait here for a person to approve."
        actions={
          canDecide ? (
            <Button variant="secondary" onClick={() => setRunning(true)} data-testid="badges-run">
              Run the check now
            </Button>
          ) : null
        }
      />
      {ran ? (
        <p role="status" className="text-sm text-text-muted" data-testid="badges-ran">
          {ran}
        </p>
      ) : null}
      <DataTable
        testId="badges-table"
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
        filtered={false}
        emptyTitle={status === 'pending' ? 'Nobody waiting' : 'Nothing here yet'}
        emptyBody={status === 'pending' ? 'The check runs every night.' : undefined}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="badges-status">Status</Label>
            <Select
              id="badges-status"
              value={status}
              onChange={(e) =>
                url.update({ status: e.target.value === 'pending' ? null : e.target.value })
              }
              data-testid="badges-filter-status">
              {(Object.keys(STATUS) as Status[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS[s]}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      <CriteriaCard canEdit={hasPermission(me.data, 'badges.criteria')} />
      <ReasonDialog
        open={!!decision}
        onOpenChange={(open) => !open && setDecision(null)}
        title={decision ? `${ACTIONS[decision.action].label}: ${decision.row.storeName}` : ''}
        description={decision ? ACTIONS[decision.action].body : ''}
        confirmLabel={decision ? ACTIONS[decision.action].label : ''}
        destructive={decision?.action === 'revoke'}
        onConfirm={async (reason) => {
          const { row, action } = decision!;
          await adminApi.decideBadge(row.id, action, { reason, expectedVersion: row.version });
          await refresh();
        }}
        onStale={() => void list.refetch()}
        testId="badge-dialog"
      />
      <ReasonDialog
        open={running}
        onOpenChange={setRunning}
        title="Run the check now"
        description="Checks every store against the criteria, as the nightly job does. Stores that no longer qualify lose the badge."
        confirmLabel="Run now"
        onConfirm={async (reason) => {
          const r = await adminApi.runBadgeJob({ reason, expectedVersion: 0 });
          setRan(
            `Checked: ${r.newCandidates} new for approval, ${r.removed} removed, ${r.sold100Awarded} new “100+ sold”.`,
          );
          await refresh();
        }}
        testId="badge-run-dialog"
      />
    </>
  );
}

const FIELDS: { key: Exclude<keyof BadgeCriteria, 'version'>; label: string }[] = [
  { key: 'verifiedMinTier', label: 'Identity tier at least' },
  { key: 'verifiedMinDays', label: 'Days on Nexa at least' },
  { key: 'verifiedMinSales', label: 'Completed sales at least' },
  { key: 'verifiedMaxDisputeRatePct', label: 'Dispute rate under (%)' },
  { key: 'verifiedReviewDisputeRatePct', label: 'Re-check a badge at dispute rate (%)' },
  { key: 'strikeFreeDays', label: 'Days without a strike' },
  { key: 'soldBadgeMinSales', label: 'Sales for “100+ sold”' },
];

function CriteriaCard({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: queryKeys.badgeCriteria,
    queryFn: () => adminApi.getBadgeCriteria(),
  });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  if (q.isPending) return <Skeleton className="h-40" />;
  if (q.isError)
    return <ErrorState error={q.error} onRetry={() => void q.refetch()} testId="criteria-error" />;
  const saved = q.data;
  const changed = FIELDS.filter(
    (f) => draft[f.key] !== undefined && draft[f.key] !== String(saved[f.key]),
  );
  const invalid = changed.some((f) => !/^\d+(\.\d+)?$/.test(draft[f.key]!));
  return (
    <Card className="flex flex-col gap-4" data-testid="badge-criteria">
      <div>
        <h2 className="text-lg font-semibold">What a store needs</h2>
        <p className="text-sm text-text-muted">
          {canEdit ? 'Changes apply at the next check.' : 'Only a super-admin can change these.'}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {FIELDS.map((f) => (
          <div key={f.key} className="flex flex-col justify-end gap-1">
            <Label htmlFor={`criteria-${f.key}`}>{f.label}</Label>
            <Input
              id={`criteria-${f.key}`}
              inputMode="decimal"
              value={draft[f.key] ?? String(saved[f.key])}
              disabled={!canEdit}
              onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
              data-testid={`criteria-${f.key}`}
            />
          </div>
        ))}
      </div>
      {invalid ? <p className="text-sm text-error">Use numbers only.</p> : null}
      {canEdit ? (
        <div className="flex justify-end">
          <Button
            disabled={!changed.length || invalid}
            onClick={() => setConfirming(true)}
            data-testid="criteria-save">
            Save changes
          </Button>
        </div>
      ) : null}
      <ReasonDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Change the badge criteria"
        description="This changes who can be Verified. Stores that no longer qualify lose the badge at the next check."
        confirmLabel="Change criteria"
        onConfirm={async (reason) => {
          await adminApi.updateBadgeCriteria({
            criteria: Object.fromEntries(changed.map((f) => [f.key, Number(draft[f.key])])),
            reason,
            expectedVersion: saved.version,
          });
          setDraft({});
          await queryClient.invalidateQueries({ queryKey: ['admin', 'badges'] });
        }}
        onStale={() => void q.refetch()}
        testId="criteria-dialog">
        <ul className="text-sm">
          {changed.map((f) => (
            <li key={f.key}>
              {f.label}: {saved[f.key]} → {draft[f.key]}
            </li>
          ))}
        </ul>
      </ReasonDialog>
    </Card>
  );
}
