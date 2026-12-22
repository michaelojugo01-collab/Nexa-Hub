import {
  SELLER_NOTE_MAX,
  SELLER_NOTE_MIN,
  type ModerationItem,
  type ModerationQuery,
  type ModerationSource,
} from '@nexa/api-contract';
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
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';
import { useFlag } from '@/lib/use-flag';
import { useExport } from '@/lib/use-export';

const PAGE_SIZE = 25;
const FILTERS = ['status', 'source', 'sort'] as const;

export const SOURCE_LABEL: Record<ModerationSource, string> = {
  keyword: 'Screening words',
  report: 'Sent from a report',
  category_change: 'Category now prohibited',
  academic_flag: 'Campus words (review)',
  academic_block: 'Campus words (blocked)',
};

/** R7: what a campus-word item means for the moderator. */
const SOURCE_HELP: Partial<Record<ModerationSource, string>> = {
  academic_flag:
    'Held by a campus word. Teaching and original notes are fine; work done for a student, or leaked exams, are not.',
  academic_block:
    'Refused at publish by a campus word, so it isn’t live. Approve it only if the word is used innocently: that publishes the listing.',
};

const h = createColumnHelper<typeof tableKitFeatures, ModerationItem>();
const columns = [
  h.accessor((i) => i.product.title, {
    id: 'product',
    header: 'Listing',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.product.title}</span>
        <span className="text-xs text-text-muted">
          {row.original.seller.storeName} · {row.original.product.typeName}
        </span>
      </div>
    ),
  }),
  h.accessor('source', { header: 'Why', cell: ({ getValue }) => SOURCE_LABEL[getValue()] }),
  h.accessor((i) => i.matched.join(', ') || '—', { id: 'matched', header: 'Matched' }),
  h.accessor('reportCount', { id: 'reports', header: 'Open reports' }),
  h.accessor('createdAt', {
    id: 'created',
    header: 'In queue since',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
  h.accessor((i) => i.decision?.by.name ?? '—', { id: 'decided_by', header: 'Decided by' }),
];

/** The moderation queue: oldest first, so nothing waits too long. */
export function ModerationPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const exporter = useExport();
  const studentsOn = useFlag('studentMarketplace');
  const sources = (Object.keys(SOURCE_LABEL) as ModerationSource[]).filter(
    (s) => studentsOn || !s.startsWith('academic_'),
  );
  const query: ModerationQuery = {
    status: (url.values.status || 'pending') as ModerationQuery['status'],
    source: (url.values.source || undefined) as ModerationQuery['source'],
    sort: (url.values.sort || undefined) as ModerationQuery['sort'],
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.moderation(query),
    queryFn: ({ signal }) => adminApi.listModeration(query, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Moderation"
        description="Listings held by screening words, sent from reports or in a newly prohibited category."
      />
      <Link
        to="/moderation/tip-messages"
        className="self-start text-sm text-text underline"
        data-testid="moderation-tip-messages-link">
        Reported tip messages
      </Link>
      {exporter.error ? (
        <p role="alert" className="text-sm text-error" data-testid="moderation-export-error">
          {errorMessage(exporter.error)}
        </p>
      ) : null}
      <DataTable
        testId="moderation-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(i) => i.id}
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
        filtered={!!url.values.source}
        emptyTitle={query.status === 'pending' ? 'Nothing waiting' : 'Nothing here yet'}
        emptyBody={
          query.status === 'pending' ? 'Held listings appear here, oldest first.' : undefined
        }
        onClearFilters={() => url.update({ source: null })}
        onRowClick={(i) => navigate(`/moderation/${encodeURIComponent(i.id)}`)}
        exporting={exporter.isPending}
        onExport={() =>
          exporter.mutate({
            table: 'moderation',
            filters: Object.fromEntries(
              FILTERS.filter((k) => url.values[k]).map((k) => [k, url.values[k]]),
            ),
            columns: columns.map((c) => c.id!).filter((id) => !url.hiddenColumns.includes(id)),
          })
        }
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="moderation-status">Status</Label>
              <Select
                id="moderation-status"
                value={url.values.status || 'pending'}
                onChange={(e) =>
                  url.update({ status: e.target.value === 'pending' ? null : e.target.value })
                }
                data-testid="moderation-filter-status">
                <option value="pending">Waiting</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="moderation-source">Why</Label>
              <Select
                id="moderation-source"
                value={url.values.source}
                onChange={(e) => url.update({ source: e.target.value || null })}
                data-testid="moderation-filter-source">
                <option value="">All</option>
                {sources.map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_LABEL[s]}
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

/** Words in the text that the screening matched, highlighted (display only). */
function Highlighted({ text, words }: { text: string; words: string[] }) {
  if (!words.length || !text) return <>{text}</>;
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = text.split(new RegExp(`(${escaped.join('|')})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        words.some((w) => w.toLowerCase() === part.toLowerCase()) ? (
          <mark key={i} className="rounded bg-warning-bg px-0.5 text-warning">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

export function ModerationItemPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const item = useQuery({
    queryKey: queryKeys.moderationItem(id),
    queryFn: () => adminApi.getModerationItem(id),
  });
  const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null);
  const decide = useMutation({
    mutationFn: ({
      outcome,
      reason,
      sellerNote,
      version,
    }: {
      outcome: 'approve' | 'reject';
      reason: string;
      sellerNote: string;
      version: number;
    }) =>
      outcome === 'approve'
        ? adminApi.approveListing(id, { reason, expectedVersion: version })
        : adminApi.rejectListing(id, { reason, sellerNote, expectedVersion: version }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.moderationItem(id), updated);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'moderation', 'list'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'reports'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (item.isLoading) return <LoadingRows testId="moderation-item-loading" />;
  if (item.error || !item.data) {
    return (
      <ErrorState
        error={item.error}
        onRetry={() => void item.refetch()}
        testId="moderation-item-error"
      />
    );
  }
  const m = item.data;
  const p = m.product;

  return (
    <div className="flex flex-col gap-6" data-testid="moderation-item">
      <Link to="/moderation" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Moderation
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{p.title}</h1>
            <Badge
              variant={
                m.status === 'pending' ? 'warning' : m.status === 'approved' ? 'success' : 'error'
              }
              data-testid="moderation-item-status">
              {m.status === 'pending'
                ? 'Waiting'
                : m.status === 'approved'
                  ? 'Approved'
                  : 'Rejected'}
            </Badge>
          </div>
          <p className="text-sm text-text-muted">
            {SOURCE_LABEL[m.source]} · in the queue since {formatDateTime(m.createdAt)} · listing{' '}
            {p.state.replace('_', ' ')}
          </p>
        </div>
        <div className="flex gap-2">
          {m.can.approve ? (
            <Button onClick={() => setDialog('approve')} data-testid="moderation-approve">
              Approve
            </Button>
          ) : null}
          {m.can.reject ? (
            <Button
              variant="destructive"
              onClick={() => setDialog('reject')}
              data-testid="moderation-reject">
              Reject
            </Button>
          ) : null}
        </div>
      </div>

      {SOURCE_HELP[m.source] && m.status === 'pending' ? (
        <p
          role="status"
          className="rounded-md bg-warning-bg p-3 text-sm text-warning"
          data-testid="moderation-academic">
          {SOURCE_HELP[m.source]}
        </p>
      ) : null}

      {p.prohibitedCategory ? (
        <p
          role="status"
          className="rounded-md bg-error-bg p-3 text-sm text-error"
          data-testid="moderation-prohibited">
          “{p.categoryName}” is a prohibited category, so this listing can only be rejected.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-3 font-medium text-text">Listing</h2>
          <div className="flex gap-4">
            {p.coverUrl ? (
              <img
                src={p.coverUrl}
                alt=""
                className="h-24 w-32 rounded-md bg-surface-muted object-cover"
              />
            ) : null}
            <dl className="flex flex-1 flex-col gap-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-text-muted">Type</dt>
                <dd className="text-text">{p.typeName}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-text-muted">Category</dt>
                <dd className="text-text">{p.categoryName ?? '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-text-muted">Price</dt>
                <dd className="text-text">{p.price ? formatKobo(p.price.amountKobo) : '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-text-muted">Open reports</dt>
                <dd className="text-text">{m.reportCount}</dd>
              </div>
            </dl>
          </div>
          <p className="mt-4 whitespace-pre-wrap text-sm text-text" data-testid="moderation-text">
            <Highlighted text={`${p.title}\n\n${p.description ?? ''}`} words={m.matched} />
          </p>
          {m.matched.length ? (
            <div className="mt-3 flex flex-wrap gap-1" data-testid="moderation-matched">
              {m.matched.map((w) => (
                <Badge key={w} variant="warning">
                  {w}
                </Badge>
              ))}
            </div>
          ) : null}
        </Card>
        <Card>
          <h2 className="mb-3 font-medium text-text">Seller</h2>
          <dl className="flex flex-col gap-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-text-muted">Name</dt>
              <dd>
                {m.seller.userId ? (
                  <Link
                    to={`/users/${encodeURIComponent(m.seller.userId)}`}
                    className="text-accent"
                    data-testid="moderation-seller">
                    {m.seller.name}
                  </Link>
                ) : (
                  m.seller.name
                )}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-muted">Store</dt>
              <dd className="text-text">
                {m.seller.storeName} (/{m.seller.storeSlug})
              </dd>
            </div>
          </dl>
          {m.decision ? (
            <div className="mt-4 flex flex-col gap-1 text-sm" data-testid="moderation-decision">
              <h3 className="font-medium text-text">Decision</h3>
              <p className="text-text-muted">
                {formatDateTime(m.decision.at)} · {m.decision.by.name} (
                {ROLE_LABEL[m.decision.by.role]})
              </p>
              <p className="text-text">Reason: {m.decision.reason}</p>
              {m.decision.sellerNote ? (
                <p className="text-text">Note for the seller: {m.decision.sellerNote}</p>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>

      {dialog ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title={dialog === 'approve' ? 'Approve this listing' : 'Reject this listing'}
          description={
            dialog === 'approve'
              ? 'It goes live (or stays live) and leaves the queue.'
              : 'It goes back to unpublished. The seller sees your note and can fix it and publish again.'
          }
          confirmLabel={dialog === 'approve' ? 'Approve' : 'Reject'}
          destructive={dialog === 'reject'}
          note={
            dialog === 'reject'
              ? {
                  label: 'Note for the seller (they see this)',
                  placeholder: 'What has to change before it can go on sale?',
                  min: SELLER_NOTE_MIN,
                  max: SELLER_NOTE_MAX,
                }
              : undefined
          }
          testId={`moderation-${dialog}-dialog`}
          onConfirm={(reason, sellerNote) =>
            decide.mutateAsync({ outcome: dialog, reason, sellerNote, version: m.version })
          }
          onStale={() => void item.refetch()}
        />
      ) : null}
    </div>
  );
}
