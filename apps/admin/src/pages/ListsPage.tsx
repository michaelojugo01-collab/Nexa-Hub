import type {
  NameClaim,
  NameClaimsQuery,
  ProhibitedCategory,
  ReservedName,
  ReservedNamesQuery,
  ScreeningKeyword,
} from '@nexa/api-contract';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useUrlState } from '@/lib/url-state';
import { useFlag } from '@/lib/use-flag';
import { useMe } from '@/lib/use-me';

const TABS = [
  { key: 'categories', label: 'Prohibited categories' },
  { key: 'keywords', label: 'Screening words' },
  { key: 'campus', label: 'Campus words' },
  { key: 'reserved', label: 'Reserved names' },
  { key: 'claims', label: 'Name claims' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/** A pending change waiting for its reason. */
type Pending = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  testId: string;
  run: (reason: string) => Promise<unknown>;
  onStale?: () => void;
};

function useAfterChange() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'lists'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'moderation'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
  };
}

const OwnerApproval = () => (
  <Badge variant="warning" title="Placeholder: the owner hasn’t approved this entry yet">
    Needs owner approval
  </Badge>
);

/** Prohibited categories, screening words, campus words (R7), reserved names and name claims. */
export function ListsPage() {
  const url = useUrlState(['tab', 'q', 'claimStatus'] as const);
  // R7: campus words exist only while the student marketplace is on.
  const studentsOn = useFlag('studentMarketplace');
  const tabs = TABS.filter((t) => t.key !== 'campus' || studentsOn);
  const tab: Tab = tabs.some((t) => t.key === url.values.tab)
    ? (url.values.tab as Tab)
    : 'categories';
  const me = useMe().data;
  const canEdit = hasPermission(me, 'lists.edit');
  const [pending, setPending] = useState<Pending | null>(null);

  return (
    <>
      <PageHeader
        title="Lists"
        description={
          canEdit
            ? 'What can’t be sold, which words hold a listing for review, and which names are reserved. Every change needs a reason.'
            : 'Your role can see these lists but not change them.'
        }
      />
      <div className="flex gap-1 border-b border-border" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => url.update({ tab: t.key === 'categories' ? null : t.key, q: null })}
            className={
              tab === t.key
                ? 'border-b-2 border-primary px-3 py-2 text-sm font-medium text-text'
                : 'border-b-2 border-transparent px-3 py-2 text-sm text-text-muted'
            }
            data-testid={`lists-tab-${t.key}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'categories' ? <Categories canEdit={canEdit} onChange={setPending} /> : null}
      {tab === 'keywords' ? (
        <Keywords key="general" list="general" canEdit={canEdit} onChange={setPending} />
      ) : null}
      {tab === 'campus' ? (
        <Keywords key="campus" list="campus" canEdit={canEdit} onChange={setPending} />
      ) : null}
      {tab === 'reserved' ? (
        <ReservedNames
          canEdit={canEdit}
          onChange={setPending}
          q={url.values.q}
          setQ={(q) => url.update({ q: q || null }, false)}
        />
      ) : null}
      {tab === 'claims' ? (
        <Claims
          canFile={hasPermission(me, 'name_claims.file')}
          onChange={setPending}
          status={url.values.claimStatus}
          setStatus={(s) => url.update({ claimStatus: s || null })}
        />
      ) : null}
      {pending ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setPending(null)}
          title={pending.title}
          description={pending.description}
          confirmLabel={pending.confirmLabel}
          destructive={pending.destructive}
          testId={pending.testId}
          onConfirm={(reason) => pending.run(reason)}
          onStale={pending.onStale}
        />
      ) : null}
    </>
  );
}

function AddForm({
  testId,
  children,
  onSubmit,
  label,
}: {
  testId: string;
  children: ReactNode;
  onSubmit: () => void;
  label: string;
}) {
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      data-testid={testId}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}>
      {children}
      <Button type="submit" data-testid={`${testId}-submit`}>
        {label}
      </Button>
    </form>
  );
}

function StatusCell({ status }: { status: 'active' | 'retired' }) {
  return (
    <Badge variant={status === 'active' ? 'success' : 'outline'}>
      {status === 'active' ? 'Active' : 'Retired'}
    </Badge>
  );
}

function Categories({ canEdit, onChange }: { canEdit: boolean; onChange: (p: Pending) => void }) {
  const list = useQuery({
    queryKey: queryKeys.prohibitedCategories,
    queryFn: () => adminApi.listProhibitedCategories(),
  });
  const after = useAfterChange();
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');

  const toggle = (c: ProhibitedCategory) =>
    onChange({
      title: c.status === 'active' ? `Retire “${c.name}”` : `Prohibit “${c.name}” again`,
      description:
        c.status === 'active'
          ? 'Sellers can use this category again. Listings already rejected stay as they are.'
          : 'Sellers can’t use it. Live listings in it go to the moderation queue (not taken down).',
      confirmLabel: c.status === 'active' ? 'Retire' : 'Prohibit',
      destructive: c.status !== 'active',
      testId: `category-${c.slug}-dialog`,
      run: async (reason) => {
        await adminApi.updateProhibitedCategory(c.id, {
          status: c.status === 'active' ? 'retired' : 'active',
          reason,
          expectedVersion: c.version,
        });
        after();
      },
      onStale: () => void list.refetch(),
    });

  return (
    <div className="flex flex-col gap-4">
      {canEdit ? (
        <Card>
          <AddForm
            testId="category-add"
            label="Prohibit category"
            onSubmit={() =>
              onChange({
                title: `Prohibit “${name.trim()}”`,
                description:
                  'Sellers can’t pick it any more. Live listings in it go to the moderation queue; nothing is taken down automatically.',
                confirmLabel: 'Prohibit',
                destructive: true,
                testId: 'category-add-dialog',
                run: async (reason) => {
                  await adminApi.addProhibitedCategory({
                    slug: slug.trim(),
                    name: name.trim(),
                    reason,
                  });
                  setSlug('');
                  setName('');
                  after();
                },
              })
            }>
            <div className="flex flex-col gap-1">
              <Label htmlFor="category-slug">Category slug</Label>
              <Input
                id="category-slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="e.g. betting-tips"
                data-testid="category-add-slug"
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="category-name">Name</Label>
              <Input
                id="category-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Betting tips"
                data-testid="category-add-name"
                required
              />
            </div>
          </AddForm>
        </Card>
      ) : null}
      {list.isLoading ? (
        <LoadingRows testId="categories-loading" />
      ) : list.error ? (
        <ErrorState
          error={list.error}
          onRetry={() => void list.refetch()}
          testId="categories-error"
        />
      ) : !list.data?.data.length ? (
        <EmptyState title="No prohibited categories" testId="categories-empty" />
      ) : (
        <Card className="divide-y divide-border p-0" data-testid="categories-list">
          {list.data.data.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between gap-4 p-4"
              data-testid={`category-${c.slug}`}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-text">{c.name}</span>
                  <code className="text-xs text-text-muted">{c.slug}</code>
                  <StatusCell status={c.status} />
                  {c.needsOwnerApproval ? <OwnerApproval /> : null}
                </div>
                <p className="text-xs text-text-subtle">
                  {c.liveListings} live listing{c.liveListings === 1 ? '' : 's'} ·{' '}
                  {c.addedBy ? `added by ${c.addedBy.name}` : 'placeholder list'} ·{' '}
                  {formatDate(c.addedAt)}
                </p>
              </div>
              {canEdit ? (
                <Button
                  size="sm"
                  variant={c.status === 'active' ? 'secondary' : 'destructive'}
                  onClick={() => toggle(c)}
                  data-testid={`category-${c.slug}-toggle`}>
                  {c.status === 'active' ? 'Retire' : 'Prohibit again'}
                </Button>
              ) : null}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

const HOLD = 'New and republished listings with this word are held for review.';
const REFUSE = 'New and republished listings with this word are refused, with the reason.';

function Keywords({
  list: which,
  canEdit,
  onChange,
}: {
  list: 'general' | 'campus';
  canEdit: boolean;
  onChange: (p: Pending) => void;
}) {
  const campus = which === 'campus';
  const [action, setAction] = useState<'flag' | 'block'>('flag');
  const list = useQuery({
    queryKey: queryKeys.keywords(which),
    queryFn: () => adminApi.listKeywords({ list: which }),
  });
  const after = useAfterChange();
  const [term, setTerm] = useState('');

  const toggle = (k: ScreeningKeyword) =>
    onChange({
      title: k.status === 'active' ? `Retire “${k.term}”` : `Use “${k.term}” again`,
      description:
        k.status === 'active'
          ? k.action === 'block'
            ? 'New and republished listings with this word are no longer refused.'
            : 'New and republished listings with this word are no longer held.'
          : k.action === 'block'
            ? REFUSE
            : HOLD,
      confirmLabel: k.status === 'active' ? 'Retire' : 'Use again',
      testId: `keyword-${k.id}-dialog`,
      run: async (reason) => {
        await adminApi.updateKeyword(k.id, {
          status: k.status === 'active' ? 'retired' : 'active',
          reason,
          expectedVersion: k.version,
        });
        after();
      },
      onStale: () => void list.refetch(),
    });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">
        {campus
          ? 'For ghostwriting and leaked exams. Whole words or phrases, any case. “Block” refuses the listing and opens a moderation item; “Hold” sends it to review. Past questions stay allowed.'
          : 'Whole words or phrases, any case. A match holds a new or republished listing in the moderation queue; listings already live are not re-checked.'}
      </p>
      {canEdit ? (
        <Card>
          <AddForm
            testId="keyword-add"
            label="Add word"
            onSubmit={() =>
              onChange({
                title: `${action === 'block' ? 'Block' : 'Hold'} listings with “${term.trim()}”`,
                description:
                  action === 'block'
                    ? REFUSE
                    : 'New and republished listings that contain it wait for a moderator.',
                confirmLabel: 'Add word',
                testId: 'keyword-add-dialog',
                run: async (reason) => {
                  await adminApi.addKeyword({
                    term: term.trim(),
                    reason,
                    ...(campus ? { list: which, action } : {}),
                  });
                  setTerm('');
                  after();
                },
              })
            }>
            <div className="flex flex-col gap-1">
              <Label htmlFor="keyword-term">Word or phrase</Label>
              <Input
                id="keyword-term"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                data-testid="keyword-add-term"
                required
              />
            </div>
            {campus ? (
              <div className="flex flex-col gap-1">
                <Label htmlFor="keyword-action">What happens</Label>
                <Select
                  id="keyword-action"
                  value={action}
                  onChange={(e) => setAction(e.target.value as 'flag' | 'block')}
                  data-testid="keyword-add-action">
                  <option value="flag">Hold for review</option>
                  <option value="block">Block</option>
                </Select>
              </div>
            ) : null}
          </AddForm>
        </Card>
      ) : null}
      {list.isLoading ? (
        <LoadingRows testId="keywords-loading" />
      ) : list.error ? (
        <ErrorState
          error={list.error}
          onRetry={() => void list.refetch()}
          testId="keywords-error"
        />
      ) : !list.data?.data.length ? (
        <EmptyState title="No screening words" testId="keywords-empty" />
      ) : (
        <Card className="divide-y divide-border p-0" data-testid="keywords-list">
          {list.data.data.map((k) => (
            <div
              key={k.id}
              className="flex items-center justify-between gap-4 px-4 py-3"
              data-testid={`keyword-${k.id}`}>
              <div className="flex items-center gap-2">
                <span className="font-medium text-text">{k.term}</span>
                {campus ? (
                  <Badge variant={k.action === 'block' ? 'error' : 'warning'}>
                    {k.action === 'block' ? 'Block' : 'Hold'}
                  </Badge>
                ) : null}
                <StatusCell status={k.status} />
                {k.needsOwnerApproval ? <OwnerApproval /> : null}
                <span className="text-xs text-text-subtle">
                  {k.addedBy ? `added by ${k.addedBy.name}` : 'placeholder list'}
                </span>
              </div>
              {canEdit ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => toggle(k)}
                  data-testid={`keyword-${k.id}-toggle`}>
                  {k.status === 'active' ? 'Retire' : 'Use again'}
                </Button>
              ) : null}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

const KIND_LABEL: Record<ReservedName['kind'], string> = {
  platform: 'Platform',
  brand: 'Brand',
  creator: 'Creator',
};

const rh = createColumnHelper<typeof tableKitFeatures, ReservedName>();

function ReservedNames({
  canEdit,
  onChange,
  q,
  setQ,
}: {
  canEdit: boolean;
  onChange: (p: Pending) => void;
  q: string;
  setQ: (q: string) => void;
}) {
  const url = useUrlState(['q'] as const);
  const after = useAfterChange();
  const [search, setSearch] = useState(q);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ReservedName['kind']>('brand');
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (search.trim() !== q) setQ(search.trim());
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const query: ReservedNamesQuery = { q: q || undefined, cursor: url.cursor, limit: 25 };
  const list = useQuery({
    queryKey: queryKeys.reservedNames(query),
    queryFn: ({ signal }) => adminApi.listReservedNames(query, { signal }),
    placeholderData: keepPreviousData,
  });

  const columns = [
    rh.accessor('name', {
      header: 'Name',
      enableHiding: false,
      cell: ({ getValue }) => <span className="font-medium">{getValue()}</span>,
    }),
    rh.accessor('kind', { header: 'Kind', cell: ({ getValue }) => KIND_LABEL[getValue()] }),
    rh.accessor((r) => r.heldFor?.name ?? '—', { id: 'held_for', header: 'Held for' }),
    rh.accessor((r) => r.addedBy?.name ?? 'Platform list', { id: 'added_by', header: 'Added by' }),
    rh.display({
      id: 'actions',
      header: '',
      enableHiding: false,
      cell: ({ row }) =>
        canEdit ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              const r = row.original;
              onChange({
                title: `Free “${r.name}”`,
                description: 'Anyone can take this name as a username or store link again.',
                confirmLabel: 'Free name',
                destructive: true,
                testId: `reserved-${r.name}-dialog`,
                run: async (reason) => {
                  await adminApi.removeReservedName(r.name, { reason });
                  after();
                },
              });
            }}
            data-testid={`reserved-${row.original.name}-remove`}>
            Free
          </Button>
        ) : null,
    }),
  ];

  return (
    <div className="flex flex-col gap-4">
      {canEdit ? (
        <Card>
          <AddForm
            testId="reserved-add"
            label="Reserve name"
            onSubmit={() =>
              onChange({
                title: `Reserve “${name.trim().toLowerCase()}”`,
                description:
                  'Nobody can take it as a username or store link until it is freed or claimed.',
                confirmLabel: 'Reserve',
                testId: 'reserved-add-dialog',
                run: async (reason) => {
                  await adminApi.addReservedName({ name: name.trim().toLowerCase(), kind, reason });
                  setName('');
                  after();
                },
              })
            }>
            <div className="flex flex-col gap-1">
              <Label htmlFor="reserved-name">Name</Label>
              <Input
                id="reserved-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-testid="reserved-add-name"
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="reserved-kind">Kind</Label>
              <Select
                id="reserved-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as ReservedName['kind'])}
                data-testid="reserved-add-kind">
                {(Object.keys(KIND_LABEL) as ReservedName['kind'][]).map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </Select>
            </div>
          </AddForm>
        </Card>
      ) : null}
      <DataTable
        testId="reserved-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(r) => r.name}
        isLoading={list.isLoading}
        isFetching={list.isFetching && !list.isLoading}
        error={list.error}
        onRetry={() => void list.refetch()}
        total={list.data?.total}
        pageNumber={url.pageNumber}
        pageSize={25}
        hasNext={!!list.data?.nextCursor}
        onNext={() => list.data?.nextCursor && url.nextPage(list.data.nextCursor)}
        onPrev={url.prevPage}
        hiddenColumns={[]}
        onHiddenColumnsChange={() => {}}
        filtered={!!q}
        emptyTitle="No reserved names"
        onClearFilters={() => {
          setSearch('');
          setQ('');
        }}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor="reserved-q">Search</Label>
            <Input
              id="reserved-q"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-testid="reserved-search"
            />
          </div>
        }
      />
    </div>
  );
}

const CLAIM_LABEL: Record<NameClaim['status'], string> = {
  pending: 'Waiting',
  approved: 'Approved',
  rejected: 'Rejected',
};

function Claims({
  canFile,
  onChange,
  status,
  setStatus,
}: {
  canFile: boolean;
  onChange: (p: Pending) => void;
  status: string;
  setStatus: (s: string) => void;
}) {
  const after = useAfterChange();
  const query: NameClaimsQuery = {
    status: (status || undefined) as NameClaimsQuery['status'],
    limit: 50,
  };
  const list = useQuery({
    queryKey: queryKeys.nameClaims(query),
    queryFn: ({ signal }) => adminApi.listNameClaims(query, { signal }),
  });
  const [name, setName] = useState('');
  const [userId, setUserId] = useState('');
  const [evidence, setEvidence] = useState('');

  const decide = (c: NameClaim, outcome: 'approve' | 'reject') =>
    onChange({
      title:
        outcome === 'approve'
          ? `Give “${c.name}” to ${c.claimant.name}`
          : `Reject the claim on “${c.name}”`,
      description:
        outcome === 'approve'
          ? 'Only this user can take the name. It stays reserved for everyone else.'
          : 'The name stays reserved for nobody.',
      confirmLabel: outcome === 'approve' ? 'Approve claim' : 'Reject claim',
      destructive: outcome === 'reject',
      testId: `claim-${c.id}-${outcome}-dialog`,
      run: async (reason) => {
        await adminApi.decideNameClaim(c.id, { outcome, reason, expectedVersion: c.version });
        after();
      },
      onStale: () => void list.refetch(),
    });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">
        A creator or brand asks for a reserved name. One admin files the claim with the evidence;
        another decides.
      </p>
      {canFile ? (
        <Card>
          <AddForm
            testId="claim-file"
            label="File claim"
            onSubmit={() =>
              onChange({
                title: `File a claim on “${name.trim().toLowerCase()}”`,
                description: 'Another admin decides it. You can’t decide your own claim.',
                confirmLabel: 'File claim',
                testId: 'claim-file-dialog',
                run: async (reason) => {
                  await adminApi.fileNameClaim({
                    name: name.trim().toLowerCase(),
                    userId: userId.trim(),
                    evidence: evidence.trim(),
                    reason,
                  });
                  setName('');
                  setUserId('');
                  setEvidence('');
                  after();
                },
              })
            }>
            <div className="flex flex-col gap-1">
              <Label htmlFor="claim-name">Reserved name</Label>
              <Input
                id="claim-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-testid="claim-file-name"
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="claim-user">User id</Label>
              <Input
                id="claim-user"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="usr_…"
                data-testid="claim-file-user"
                required
              />
            </div>
            <div className="flex min-w-[20rem] flex-1 flex-col gap-1">
              <Label htmlFor="claim-evidence">Evidence (10–1,000 characters)</Label>
              <Textarea
                id="claim-evidence"
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
                data-testid="claim-file-evidence"
                required
              />
            </div>
          </AddForm>
        </Card>
      ) : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor="claims-status">Status</Label>
        <Select
          id="claims-status"
          className="w-48"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          data-testid="claims-filter-status">
          <option value="">All</option>
          {(Object.keys(CLAIM_LABEL) as NameClaim['status'][]).map((s) => (
            <option key={s} value={s}>
              {CLAIM_LABEL[s]}
            </option>
          ))}
        </Select>
      </div>
      {list.isLoading ? (
        <LoadingRows testId="claims-loading" />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} testId="claims-error" />
      ) : !list.data?.data.length ? (
        <EmptyState title="No name claims" testId="claims-empty" />
      ) : (
        <Card className="divide-y divide-border p-0" data-testid="claims-list">
          {list.data.data.map((c) => (
            <div
              key={c.id}
              className="flex items-start justify-between gap-4 p-4"
              data-testid={`claim-${c.id}`}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-text">{c.name}</span>
                  <span className="text-sm text-text-muted">for {c.claimant.name}</span>
                  <Badge
                    variant={
                      c.status === 'pending'
                        ? 'warning'
                        : c.status === 'approved'
                          ? 'success'
                          : 'outline'
                    }>
                    {CLAIM_LABEL[c.status]}
                  </Badge>
                </div>
                <p className="text-sm text-text">{c.evidence}</p>
                <p className="text-xs text-text-subtle">
                  Filed by {c.filedBy.name} · {formatDateTime(c.filedAt)}
                  {c.decision ? ` · decided by ${c.decision.by.name}: ${c.decision.reason}` : ''}
                </p>
              </div>
              {c.can.decide ? (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => decide(c, 'approve')}
                    data-testid={`claim-${c.id}-approve`}>
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => decide(c, 'reject')}
                    data-testid={`claim-${c.id}-reject`}>
                    Reject
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
