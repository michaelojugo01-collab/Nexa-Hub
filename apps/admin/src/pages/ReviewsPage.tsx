import type { AdminReview, AdminReviewAlert, ReviewReportReason } from '@nexa/api-contract';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { useState } from 'react';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useUrlState } from '@/lib/url-state';
import { useMe } from '@/lib/use-me';

/**
 * R11: reported and held reviews, and alerts about bursts of one-star reviews. Ratings are
 * never edited: a review is kept, hidden (restorable) or removed. The server recalculates the
 * averages and never tells the seller or the buyer the reason typed here.
 */

const PAGE_SIZE = 25;
const FILTERS = ['status'] as const;
type Status = AdminReview['status'] | 'all';
type Action = 'keep' | 'hide' | 'remove' | 'restore';

const STATUS: Record<Status, string> = {
  open: 'Waiting',
  kept: 'Kept',
  hidden: 'Hidden',
  removed: 'Removed',
  all: 'All',
};
const REASONS: Record<ReviewReportReason, string> = {
  fake: 'Looks fake',
  offensive: 'Offensive',
  off_topic: 'Off topic',
  personal_information: 'Personal information',
  conflict_of_interest: 'Conflict of interest',
};
const ACTIONS: Record<Action, { label: string; body: string }> = {
  keep: { label: 'Keep', body: 'The review shows publicly and leaves the queue.' },
  hide: {
    label: 'Hide',
    body: 'The review stops showing and leaves the average. You can restore it.',
  },
  remove: { label: 'Remove', body: 'The review is taken down for breaking the rules.' },
  restore: { label: 'Restore', body: 'The review shows publicly again and counts in the average.' },
};
/** What each state offers (the server checks again). */
const OFFERS: Record<AdminReview['status'], Action[]> = {
  open: ['keep', 'hide', 'remove'],
  kept: ['hide', 'remove'],
  hidden: ['restore', 'remove'],
  removed: ['restore'],
};

const h = createColumnHelper<typeof tableKitFeatures, AdminReview>();

export function ReviewsPage() {
  const url = useUrlState(FILTERS);
  const me = useMe();
  const queryClient = useQueryClient();
  const canAct = hasPermission(me.data, 'reviews.moderate');
  const [decision, setDecision] = useState<{ row: AdminReview; action: Action } | null>(null);
  const status = (url.values.status || 'open') as Status;
  const query = { status, cursor: url.cursor, limit: PAGE_SIZE };
  const list = useQuery({
    queryKey: queryKeys.reviews(query),
    queryFn: ({ signal }) => adminApi.listReviews(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const act = useMutation({
    mutationFn: (d: { row: AdminReview; action: Action; reason: string }) =>
      adminApi.actOnReview(d.row.id, d.action, {
        reason: d.reason,
        expectedVersion: d.row.version,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'reviews'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  const columns = [
    h.accessor('text', {
      header: 'Review',
      enableHiding: false,
      cell: ({ row: { original: r } }) => (
        <div className="flex max-w-md flex-col gap-1">
          <span role="img" aria-label={`${r.rating} out of 5`}>
            {'★'.repeat(r.rating)}
            {'☆'.repeat(5 - r.rating)}
          </span>
          <span className="whitespace-pre-wrap">{r.text ?? 'No text'}</span>
          <span className="text-xs text-text-muted">
            {r.product.title} · {r.storeSlug}
          </span>
        </div>
      ),
    }),
    h.accessor('reviewerName', {
      id: 'reviewer',
      header: 'Reviewer',
      cell: ({ row: { original: r } }) => (
        <div className="flex flex-col text-sm">
          {r.reviewerName}
          <span className="text-xs text-text-muted">{r.reviewerMasked}</span>
          <span className="text-xs text-text-muted">Account {r.accountAgeDays} days old</span>
        </div>
      ),
    }),
    h.accessor((r) => r.reports.length, {
      id: 'why',
      header: 'Why it is here',
      cell: ({ row: { original: r } }) => (
        <div className="flex max-w-xs flex-col gap-1 text-sm">
          {r.heldBy ? <span>Held by the word “{r.heldBy}”</span> : null}
          {r.reports.map((x) => (
            <span key={`${x.at}-${x.reason}`}>
              {REASONS[x.reason]}
              {x.detail ? <span className="text-text-muted">: {x.detail}</span> : null}
            </span>
          ))}
          {r.signals.map((s) => (
            <Badge key={s} variant="warning" className="self-start">
              {s}
            </Badge>
          ))}
        </div>
      ),
    }),
    h.accessor('createdAt', {
      id: 'created',
      header: 'Written',
      cell: ({ getValue }) => formatDateTime(getValue()),
    }),
    h.accessor('status', {
      header: 'Status',
      cell: ({ row: { original: r } }) => (
        <Badge
          variant={r.status === 'open' ? 'warning' : r.status === 'removed' ? 'error' : 'neutral'}
          data-testid={`review-${r.id}-status`}>
          {STATUS[r.status]}
        </Badge>
      ),
    }),
    h.display({
      id: 'actions',
      header: '',
      enableHiding: false,
      cell: ({ row: { original: r } }) =>
        canAct ? (
          <div className="flex gap-2">
            {OFFERS[r.status].map((action) => (
              <Button
                key={action}
                size="sm"
                variant={action === 'remove' ? 'destructive' : 'secondary'}
                onClick={() => setDecision({ row: r, action })}
                data-testid={`review-${r.id}-${action}`}>
                {ACTIONS[action].label}
              </Button>
            ))}
          </div>
        ) : null,
    }),
  ];

  return (
    <>
      <PageHeader
        title="Reviews"
        description="Reported and held reviews. Nobody can edit a review or its rating."
      />
      <ReviewAlerts canAct={canAct} />
      <DataTable
        testId="reviews-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(r) => r.id}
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
        emptyTitle={status === 'open' ? 'Nothing waiting' : 'Nothing here yet'}
        emptyBody={status === 'open' ? 'Reported and held reviews appear here.' : undefined}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="reviews-status">Status</Label>
            <Select
              id="reviews-status"
              value={status}
              onChange={(e) =>
                url.update({ status: e.target.value === 'open' ? null : e.target.value })
              }
              data-testid="reviews-filter-status">
              {(Object.keys(STATUS) as Status[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS[s]}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      <ReasonDialog
        open={!!decision}
        onOpenChange={(open) => !open && setDecision(null)}
        title={decision ? `${ACTIONS[decision.action].label} this review` : ''}
        description={decision ? ACTIONS[decision.action].body : ''}
        confirmLabel={decision ? `${ACTIONS[decision.action].label} review` : ''}
        destructive={decision?.action === 'remove'}
        onConfirm={(reason) => act.mutateAsync({ ...decision!, reason })}
        onStale={() => void list.refetch()}
        testId="review-dialog">
        {decision?.row.text ? (
          <blockquote className="rounded-md border border-border p-3 text-sm">
            {decision.row.text}
          </blockquote>
        ) : null}
      </ReasonDialog>
    </>
  );
}

/** Bursts of one-star reviews from new accounts: hide them all at once, or dismiss. */
function ReviewAlerts({ canAct }: { canAct: boolean }) {
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<{
    alert: AdminReviewAlert;
    action: 'hide-all' | 'dismiss';
  } | null>(null);
  const alerts = useQuery({
    queryKey: queryKeys.reviewAlerts,
    queryFn: ({ signal }) => adminApi.listReviewAlerts({}, { signal }),
  });
  if (alerts.isError) {
    return (
      <ErrorState
        error={alerts.error}
        onRetry={() => void alerts.refetch()}
        testId="review-alerts-error"
      />
    );
  }
  const open = alerts.data?.data.filter((a) => a.status === 'open') ?? [];
  const hiding = decision?.action === 'hide-all';
  return (
    <>
      {open.map((a) => (
        <Card
          key={a.id}
          className="flex flex-wrap items-center justify-between gap-4"
          data-testid={`review-alert-${a.id}`}>
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-2 text-sm font-medium">
              <Badge variant="error">Possible review bombing</Badge>
              {a.product.title}
            </span>
            <span className="text-sm text-text-muted">
              {a.oneStarCount} one-star reviews from new accounts, {formatDateTime(a.windowStart)}{' '}
              to {formatDateTime(a.windowEnd)}
            </span>
          </div>
          {canAct ? (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setDecision({ alert: a, action: 'hide-all' })}
                data-testid={`review-alert-${a.id}-hide-all`}>
                Hide all
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setDecision({ alert: a, action: 'dismiss' })}
                data-testid={`review-alert-${a.id}-dismiss`}>
                Dismiss
              </Button>
            </div>
          ) : null}
        </Card>
      ))}
      <ReasonDialog
        open={!!decision}
        onOpenChange={(o) => !o && setDecision(null)}
        title={hiding ? 'Hide these reviews' : 'Dismiss this alert'}
        description={
          hiding
            ? 'Every review in the burst stops showing and leaves the average. Each can be restored.'
            : 'The reviews stay public and the alert closes.'
        }
        confirmLabel={hiding ? 'Hide all' : 'Dismiss alert'}
        destructive={hiding}
        onConfirm={async (reason) => {
          await adminApi.actOnReviewAlert(decision!.alert.id, decision!.action, {
            reason,
            expectedVersion: decision!.alert.version,
          });
          await queryClient.invalidateQueries({ queryKey: ['admin', 'reviews'] });
          void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
        }}
        onStale={() => void alerts.refetch()}
        testId="review-alert-dialog"
      />
    </>
  );
}
