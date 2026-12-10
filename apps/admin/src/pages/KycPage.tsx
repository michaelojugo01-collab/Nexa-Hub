import type { AdminRevealedValue, KycCase, KycQuery } from '@nexa/api-contract';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft, Eye, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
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
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 25;
const FILTERS = ['status', 'kind'] as const;

const KIND_LABEL: Record<KycCase['kind'], string> = {
  tier1_manual: 'BVN/NIN manual check',
  tier2: 'Tier 2 documents',
};
const words = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

function KycStatus({ status }: { status: KycCase['status'] }) {
  return (
    <Badge
      variant={status === 'pending' ? 'warning' : status === 'approved' ? 'success' : 'error'}
      data-testid="kyc-status">
      {words(status)}
    </Badge>
  );
}

const h = createColumnHelper<typeof tableKitFeatures, KycCase>();
const columns = [
  h.accessor((k) => k.user.name, {
    id: 'seller',
    header: 'Seller',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.user.name}</span>
        <span className="text-xs text-text-muted">{row.original.user.storeName ?? '—'}</span>
      </div>
    ),
  }),
  h.accessor('kind', { header: 'Case', cell: ({ getValue }) => KIND_LABEL[getValue()] }),
  h.accessor('status', {
    header: 'Status',
    cell: ({ getValue }) => <KycStatus status={getValue()} />,
  }),
  h.accessor('tierBefore', {
    id: 'tier',
    header: 'Tier now',
    cell: ({ getValue }) => `Tier ${getValue()}`,
  }),
  h.accessor('createdAt', {
    id: 'created',
    header: 'Waiting since',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];

/** F13: manual BVN/NIN checks and Tier 2 documents, oldest first. Finance and super-admin. */
export function KycPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const query: KycQuery = {
    status: (url.values.status || 'pending') as KycQuery['status'],
    kind: (url.values.kind || undefined) as KycQuery['kind'],
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.kyc(query),
    queryFn: ({ signal }) => adminApi.listKyc(query, { signal }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Identity checks"
        description="The identity vendor decides most checks. These need a person. Numbers stay masked unless you reveal one, with a reason."
      />
      <DataTable
        testId="kyc-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(k) => k.id}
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
        hiddenColumns={url.hiddenColumns}
        onHiddenColumnsChange={url.setHiddenColumns}
        filtered={!!url.values.kind}
        emptyTitle={query.status === 'pending' ? 'Nothing waiting for a person' : 'No cases here'}
        onClearFilters={() => url.update({ kind: null })}
        onRowClick={(k) => navigate(`/kyc/${encodeURIComponent(k.id)}`)}
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="kyc-status">Status</Label>
              <Select
                id="kyc-status"
                value={url.values.status || 'pending'}
                onChange={(e) =>
                  url.update({ status: e.target.value === 'pending' ? null : e.target.value })
                }
                data-testid="kyc-filter-status">
                <option value="pending">Waiting</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="kyc-kind">Case</Label>
              <Select
                id="kyc-kind"
                value={url.values.kind}
                onChange={(e) => url.update({ kind: e.target.value || null })}
                data-testid="kyc-filter-kind">
                <option value="">All</option>
                <option value="tier1_manual">BVN/NIN manual checks</option>
                <option value="tier2">Tier 2 documents</option>
              </Select>
            </div>
          </>
        }
      />
    </>
  );
}

/** The number, masked; a reveal needs a reason, is audited and hides again after 60 s. */
function RevealNumber({ k }: { k: KycCase }) {
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState<AdminRevealedValue | null>(null);
  useEffect(() => {
    if (!revealed) return;
    const ms = Math.max(0, new Date(revealed.expiresAt).getTime() - Date.now());
    const t = window.setTimeout(() => setRevealed(null), ms);
    return () => window.clearTimeout(t);
  }, [revealed]);
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <dt className="text-sm text-text-muted">{k.idType === 'nin' ? 'NIN' : 'BVN'}</dt>
      <dd className="flex items-center gap-2 text-sm text-text">
        <span data-testid="kyc-number">{revealed ? revealed.value : (k.maskedNumber ?? '—')}</span>
        {revealed ? (
          <Badge variant="warning">Shown for 60 s</Badge>
        ) : k.can.reveal ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setOpen(true)}
            aria-label="Reveal the full number"
            data-testid="kyc-reveal">
            <Eye aria-hidden className="h-4 w-4" /> Reveal
          </Button>
        ) : null}
      </dd>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title="Reveal the full number"
        description="Only when you need it to decide this case. The reveal is logged with your reason; the number is never written to the log."
        confirmLabel="Reveal"
        testId="kyc-reveal-dialog"
        onConfirm={async (reason) => setRevealed(await adminApi.revealKycNumber(k.id, { reason }))}
      />
    </div>
  );
}

/** Opening a document asks for a reason (audited), then opens its short-lived private link. */
function DocumentLink({ k, doc }: { k: KycCase; doc: KycCase['documents'][number] }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex items-center justify-between gap-2 py-2 text-sm">
      <span className="flex flex-col">
        <span className="text-text">{doc.title}</span>
        <span className="text-xs text-text-muted">
          {doc.fileName ?? 'File'} · {doc.contentType} · {words(doc.status)}
        </span>
      </span>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => setOpen(true)}
        data-testid={`kyc-doc-${doc.kind}`}>
        <FileText aria-hidden className="h-4 w-4" /> Open
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title={`Open: ${doc.title}`}
        description="The file opens in a new tab with a link that works for 5 minutes. Opening it is logged with your reason."
        confirmLabel="Open"
        testId={`kyc-doc-${doc.kind}-dialog`}
        onConfirm={async (reason) => {
          const link = await adminApi.kycDocumentUrl(k.id, doc.id, { reason });
          window.open(link.url, '_blank', 'noopener,noreferrer');
        }}
      />
    </li>
  );
}

export function KycCasePage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const kyc = useQuery({ queryKey: queryKeys.kycCase(id), queryFn: () => adminApi.getKyc(id) });
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const saved = (k: KycCase) => {
    queryClient.setQueryData(queryKeys.kycCase(id), k);
    void queryClient.invalidateQueries({ queryKey: ['admin', 'kyc', 'list'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'users', 'detail', k.user.userId] });
  };
  const decide = useMutation({
    mutationFn: (v: {
      decision: 'approve' | 'reject';
      reason: string;
      note: string;
      version: number;
    }) =>
      v.decision === 'approve'
        ? adminApi.approveKyc(id, { reason: v.reason, expectedVersion: v.version })
        : adminApi.rejectKyc(id, {
            reason: v.reason,
            sellerNote: v.note,
            expectedVersion: v.version,
          }),
    onSuccess: saved,
  });

  if (kyc.isLoading) return <LoadingRows testId="kyc-loading" />;
  if (kyc.error || !kyc.data) {
    return <ErrorState error={kyc.error} onRetry={() => void kyc.refetch()} testId="kyc-error" />;
  }
  const k = kyc.data;
  const pending = k.status === 'pending';

  return (
    <div className="flex flex-col gap-6" data-testid="kyc-detail">
      <Link to="/kyc" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Identity checks
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{k.user.name}</h1>
            <KycStatus status={k.status} />
          </div>
          <p className="text-sm text-text-muted">
            {KIND_LABEL[k.kind]} · Tier {k.tierBefore} now · waiting since{' '}
            {formatDateTime(k.createdAt)}
          </p>
        </div>
        {pending && k.can.decide ? (
          <div className="flex gap-2">
            <Button onClick={() => setDecision('approve')} data-testid="kyc-approve">
              Approve
            </Button>
            <Button
              variant="secondary"
              onClick={() => setDecision('reject')}
              data-testid="kyc-reject">
              Reject
            </Button>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Seller</h2>
          <dl className="divide-y divide-border text-sm">
            <div className="flex justify-between py-2">
              <dt className="text-text-muted">Account</dt>
              <dd>
                <Link to={`/users/${encodeURIComponent(k.user.userId)}`} className="text-accent">
                  {k.user.name}
                </Link>
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-text-muted">Store</dt>
              <dd className="text-text">{k.user.storeName ?? '—'}</dd>
            </div>
          </dl>
        </Card>
        {k.kind === 'tier1_manual' ? (
          <Card>
            <h2 className="mb-2 font-medium text-text">Identity vendor’s answer</h2>
            <dl className="divide-y divide-border text-sm" data-testid="kyc-vendor">
              <RevealNumber k={k} />
              <div className="flex justify-between py-2">
                <dt className="text-text-muted">Date of birth</dt>
                <dd className="text-text">{k.dateOfBirth ?? '—'}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-text-muted">Name on our record</dt>
                <dd className="text-text">{k.nameOnRecord ?? '—'}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-text-muted">Name from the vendor</dt>
                <dd className="text-text">{k.vendorName ?? '—'}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-text-muted">Why it needs a person</dt>
                <dd className="text-text">{k.vendorResult ?? '—'}</dd>
              </div>
            </dl>
          </Card>
        ) : (
          <Card>
            <h2 className="mb-2 font-medium text-text">Documents</h2>
            {k.documents.length ? (
              <ul className="divide-y divide-border" data-testid="kyc-documents">
                {k.documents.map((d) => (
                  <DocumentLink key={d.id} k={k} doc={d} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-muted">No documents.</p>
            )}
          </Card>
        )}
        {k.decision ? (
          <Card className="col-span-2" data-testid="kyc-decision">
            <h2 className="mb-2 font-medium text-text">Decision</h2>
            <p className="text-sm text-text-muted">
              {formatDateTime(k.decision.at)} · {k.decision.by.name} (
              {ROLE_LABEL[k.decision.by.role]})
            </p>
            <p className="mt-1 text-sm text-text">Reason: {k.decision.reason}</p>
            {k.decision.sellerNote ? (
              <p className="mt-1 text-sm text-text">Note to the seller: {k.decision.sellerNote}</p>
            ) : null}
          </Card>
        ) : null}
      </div>

      {decision ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setDecision(null)}
          title={decision === 'approve' ? 'Approve this check' : 'Reject this check'}
          description={
            decision === 'approve'
              ? 'The server moves the seller up a tier and tells them. Their payout limit changes with it.'
              : 'The seller is told with your note and can try again.'
          }
          confirmLabel={decision === 'approve' ? 'Approve' : 'Reject'}
          destructive={decision === 'reject'}
          note={
            decision === 'reject'
              ? {
                  label: 'Note to the seller (they see this)',
                  placeholder: 'What to fix, e.g. “The proof of address is older than 3 months.”',
                  min: 10,
                  max: 300,
                }
              : undefined
          }
          testId={`kyc-${decision}-dialog`}
          onConfirm={(reason, note) =>
            decide.mutateAsync({ decision, reason, note, version: k.version })
          }
          onStale={() => void kyc.refetch()}
        />
      ) : null}
    </div>
  );
}
