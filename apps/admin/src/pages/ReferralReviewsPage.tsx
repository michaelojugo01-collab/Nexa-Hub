import type {
  AdminReferralReview,
  AdminReferralParty,
  ReferralReviewsQuery,
} from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDate, formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useUrlState } from '@/lib/url-state';
import { useMe } from '@/lib/use-me';

const PAGE_SIZE = 25;
const FILTERS = ['status'] as const;

type Status = AdminReferralReview['status'];
const STATUS: Record<Status, { label: string; variant: 'warning' | 'success' | 'error' }> = {
  pending: { label: 'Waiting', variant: 'warning' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'error' },
};
const SOURCE: Record<AdminReferralReview['source'], string> = {
  link: 'App link',
  web_ref: 'Web link',
  code_field: 'Typed the code',
};
const SEVERITY = { info: 'neutral', warning: 'warning', block: 'error' } as const;

function Signals({ review }: { review: AdminReferralReview }) {
  if (!review.signals.length) return <span className="text-text-muted">None</span>;
  return (
    <span className="flex flex-wrap gap-1" data-testid="review-signals">
      {review.signals.map((s) => (
        <Badge key={s.key} variant={SEVERITY[s.severity]}>
          {s.label}
        </Badge>
      ))}
    </span>
  );
}

const h = createColumnHelper<typeof tableKitFeatures, AdminReferralReview>();
const person = (p: AdminReferralParty) => (
  <div className="flex flex-col">
    <span className="font-medium">{p.displayName}</span>
    <span className="text-xs text-text-muted">@{p.username}</span>
  </div>
);
const columns = [
  h.accessor((r) => r.referrer.displayName, {
    id: 'referrer',
    header: 'Referrer',
    enableHiding: false,
    cell: ({ row }) => person(row.original.referrer),
  }),
  h.accessor((r) => r.referred.displayName, {
    id: 'referred',
    header: 'New member',
    cell: ({ row }) => person(row.original.referred),
  }),
  h.display({
    id: 'signals',
    header: 'Why it’s here',
    cell: ({ row }) => <Signals review={row.original} />,
  }),
  h.accessor((r) => r.heldCommission.amountKobo, {
    id: 'held',
    header: 'Held',
    cell: ({ getValue }) => <span className="tabular-nums">{formatKobo(getValue())}</span>,
  }),
  h.accessor('createdAt', {
    id: 'created',
    header: 'Joined with the code',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];

/** R8: the first 100 referrals and anything risky, oldest first. The server picks them. */
export function ReferralReviewsPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const query: ReferralReviewsQuery = {
    status: (url.values.status || 'pending') as Status,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.referralReviews(query),
    queryFn: ({ signal }) => adminApi.listReferralReviews(query, { signal }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader
        title="Referral reviews"
        description="The first 100 referrals and any with a risk signal wait here. Their commission is held until you decide."
        actions={
          list.data ? (
            <Badge variant="outline" data-testid="reviews-pending">
              {list.data.pendingCount} waiting
            </Badge>
          ) : null
        }
      />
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
        emptyTitle={query.status === 'pending' ? 'No referrals waiting' : 'No referrals here'}
        onRowClick={(r) => navigate(`/referrals/${encodeURIComponent(r.id)}`)}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="reviews-status">Status</Label>
            <Select
              id="reviews-status"
              value={url.values.status || 'pending'}
              onChange={(e) =>
                url.update({ status: e.target.value === 'pending' ? null : e.target.value })
              }
              data-testid="reviews-filter-status">
              {(Object.keys(STATUS) as Status[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS[s].label}
                </option>
              ))}
            </Select>
          </div>
        }
      />
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right text-text">{children}</dd>
    </div>
  );
}

function PartyCard({ title, p, testId }: { title: string; p: AdminReferralParty; testId: string }) {
  return (
    <Card data-testid={testId}>
      <h2 className="mb-2 font-medium text-text">{title}</h2>
      <dl className="divide-y divide-border text-sm">
        <Row label="Name">{p.displayName}</Row>
        <Row label="Username">@{p.username}</Row>
        <Row label="Phone">{p.phoneMasked}</Row>
        <Row label="Joined">{formatDate(p.joinedAt)}</Row>
        <Row label="Account">{p.isSeller ? 'Seller' : 'Buyer'}</Row>
        <Row label="Sales">{p.salesCount}</Row>
      </dl>
    </Card>
  );
}

/** Both people side by side, the signals, and approve or reject with a reason. */
export function ReferralReviewPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const canDecide = hasPermission(useMe().data, 'referrals.decide');
  const review = useQuery({
    queryKey: queryKeys.referralReview(id),
    queryFn: () => adminApi.getReferralReview(id),
  });
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const decide = useMutation({
    mutationFn: (v: { decision: 'approve' | 'reject'; reason: string; version: number }) =>
      adminApi.decideReferralReview(id, {
        decision: v.decision,
        reason: v.reason,
        expectedVersion: v.version,
      }),
    onSuccess: (r) => {
      queryClient.setQueryData(queryKeys.referralReview(id), r);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'referrals', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (review.isLoading) return <LoadingRows testId="review-loading" />;
  if (review.error || !review.data) {
    return (
      <ErrorState
        error={review.error}
        onRetry={() => void review.refetch()}
        testId="review-error"
      />
    );
  }
  const r = review.data;
  return (
    <div className="flex flex-col gap-6" data-testid="review-detail">
      <Link to="/referrals" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Referral reviews
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">
              {r.referrer.displayName} → {r.referred.displayName}
            </h1>
            <Badge variant={STATUS[r.status].variant} data-testid="review-status">
              {STATUS[r.status].label}
            </Badge>
          </div>
          <p className="text-sm text-text-muted">
            Code {r.code} · {SOURCE[r.source]} · {formatDateTime(r.createdAt)}
            {r.position ? ` · number ${r.position} of the first 100` : ''}
          </p>
        </div>
        {r.status === 'pending' && canDecide ? (
          <div className="flex gap-2">
            <Button onClick={() => setDecision('approve')} data-testid="review-approve">
              Approve
            </Button>
            <Button
              variant="secondary"
              onClick={() => setDecision('reject')}
              data-testid="review-reject">
              Reject
            </Button>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <PartyCard title="Referrer" p={r.referrer} testId="review-referrer" />
        <PartyCard title="New member" p={r.referred} testId="review-referred" />
        <Card>
          <h2 className="mb-2 font-medium text-text">Why it’s here</h2>
          <Signals review={r} />
        </Card>
        <Card>
          <h2 className="mb-2 font-medium text-text">Commission held</h2>
          <p className="text-xl font-semibold tabular-nums text-text" data-testid="review-held">
            {formatKobo(r.heldCommission.amountKobo)}
          </p>
        </Card>
        {r.decidedAt ? (
          <Card className="col-span-2" data-testid="review-decision">
            <h2 className="mb-2 font-medium text-text">Decision</h2>
            <p className="text-sm text-text-muted">
              {formatDateTime(r.decidedAt)}
              {r.decidedBy ? ` · ${r.decidedBy.name} (${ROLE_LABEL[r.decidedBy.role]})` : ''}
            </p>
            {r.reason ? <p className="mt-1 text-sm text-text">Reason: {r.reason}</p> : null}
          </Card>
        ) : null}
      </div>

      {decision ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setDecision(null)}
          title={decision === 'approve' ? 'Approve this referral' : 'Reject this referral'}
          description={
            decision === 'approve'
              ? 'The held commission is released and future sales earn.'
              : 'It never earns, and any held commission is cancelled. The referrer is told it couldn’t be counted, not why.'
          }
          confirmLabel={decision === 'approve' ? 'Approve' : 'Reject'}
          destructive={decision === 'reject'}
          testId={`review-${decision}-dialog`}
          onConfirm={(reason) => decide.mutateAsync({ decision, reason, version: r.version })}
          onStale={() => void review.refetch()}
        />
      ) : null}
    </div>
  );
}
