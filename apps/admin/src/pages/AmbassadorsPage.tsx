import type { AdminAmbassador, AmbassadorPeriodStatus } from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { useState } from 'react';
import { Link } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ReasonDialog } from '@/components/ReasonDialog';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDate, formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useUrlState } from '@/lib/url-state';
import { useMe } from '@/lib/use-me';

const PAGE_SIZE = 25;
const FILTERS = ['view', 'month', 'add'] as const;
const MONTH_VARIANT: Record<AmbassadorPeriodStatus, 'neutral' | 'warning' | 'success' | 'strong'> =
  { open: 'neutral', awaiting_approval: 'warning', approved: 'strong', paid: 'success' };
const MONTH_LABEL: Record<AmbassadorPeriodStatus, string> = {
  open: 'Still running',
  awaiting_approval: 'Waiting for approval',
  approved: 'Approved',
  paid: 'Paid',
};

/** The last few calendar months in Lagos, newest first ("2026-12"). Dates, not money. */
function recentMonths(count = 6, now = Date.now()) {
  const lagos = new Date(now + 60 * 60 * 1000);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth() - i, 1));
    return {
      key: d.toISOString().slice(0, 7),
      label: d.toLocaleDateString('en-NG', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    };
  });
}

/** R8: who is an ambassador, and approving a finished month's pay. */
export function AmbassadorsPage() {
  const url = useUrlState(FILTERS);
  const canManage = hasPermission(useMe().data, 'ambassadors.manage');
  const view = url.values.view === 'pay' ? 'pay' : 'people';
  return (
    <>
      <PageHeader
        title="Ambassadors"
        description="Campus ambassadors and their monthly pay. The server works out every amount."
        actions={
          canManage ? (
            <Button onClick={() => url.update({ add: 'new' })} data-testid="ambassador-add">
              Add an ambassador
            </Button>
          ) : null
        }
      />
      <div className="flex gap-2" role="tablist" aria-label="Ambassadors">
        {(
          [
            ['people', 'People'],
            ['pay', 'Monthly pay'],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            role="tab"
            aria-selected={view === key}
            size="sm"
            variant={view === key ? 'primary' : 'secondary'}
            onClick={() => url.update({ view: key === 'people' ? null : key, month: null })}
            data-testid={`ambassadors-tab-${key}`}>
            {label}
          </Button>
        ))}
      </div>
      {canManage && url.values.add ? (
        <AddAmbassador
          userId={url.values.add === 'new' ? null : url.values.add}
          onClose={() => url.update({ add: null })}
        />
      ) : null}
      {view === 'people' ? <People url={url} canManage={canManage} /> : <MonthlyPay url={url} />}
    </>
  );
}

type Url = ReturnType<typeof useUrlState<(typeof FILTERS)[number]>>;

function People({ url, canManage }: { url: Url; canManage: boolean }) {
  const queryClient = useQueryClient();
  const [changing, setChanging] = useState<AdminAmbassador | null>(null);
  const [removing, setRemoving] = useState<AdminAmbassador | null>(null);
  const list = useQuery({
    queryKey: queryKeys.ambassadors(url.cursor),
    queryFn: ({ signal }) =>
      adminApi.listAmbassadors({ cursor: url.cursor, limit: PAGE_SIZE }, { signal }),
    placeholderData: keepPreviousData,
  });
  const remove = useMutation({
    mutationFn: (v: { a: AdminAmbassador; reason: string }) =>
      adminApi.removeAmbassador(v.a.userId, { reason: v.reason, expectedVersion: v.a.version }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'ambassadors'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  const h = createColumnHelper<typeof tableKitFeatures, AdminAmbassador>();
  const columns = [
    h.accessor('displayName', {
      header: 'Ambassador',
      enableHiding: false,
      cell: ({ row }) => (
        <div className="flex flex-col">
          <Link to={`/users/${encodeURIComponent(row.original.userId)}`} className="font-medium">
            {row.original.displayName}
          </Link>
          <span className="text-xs text-text-muted">@{row.original.username}</span>
        </div>
      ),
    }),
    h.accessor((a) => a.campus.name, { id: 'campus', header: 'Campus' }),
    h.accessor('active', {
      header: 'Status',
      cell: ({ row }) => (
        <Badge
          variant={row.original.active ? 'success' : 'neutral'}
          data-testid={`ambassador-status-${row.original.userId}`}>
          {row.original.active ? 'Active' : 'Removed'}
        </Badge>
      ),
    }),
    h.accessor('since', { header: 'Since', cell: ({ getValue }) => formatDate(getValue()) }),
    h.accessor((a) => a.current?.progressLabel ?? '', {
      id: 'progress',
      header: 'This month',
      cell: ({ getValue }) => getValue() || '—',
    }),
    h.accessor((a) => a.current?.total.amountKobo ?? null, {
      id: 'total',
      header: 'So far',
      cell: ({ getValue }) => {
        const kobo = getValue();
        return <span className="tabular-nums">{kobo === null ? '—' : formatKobo(kobo)}</span>;
      },
    }),
    h.display({
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        canManage ? (
          <span className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setChanging(row.original)}
              data-testid={`ambassador-campus-${row.original.userId}`}>
              {row.original.active ? 'Change campus' : 'Add again'}
            </Button>
            {row.original.active ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setRemoving(row.original)}
                data-testid={`ambassador-remove-${row.original.userId}`}>
                Remove
              </Button>
            ) : null}
          </span>
        ) : null,
    }),
  ];

  return (
    <>
      <DataTable
        testId="ambassadors-table"
        columns={columns}
        data={list.data?.data}
        getRowId={(a) => a.userId}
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
        emptyTitle="No ambassadors yet"
        emptyBody="Add someone and choose their campus."
      />
      {changing ? <CampusDialog person={changing} onClose={() => setChanging(null)} /> : null}
      {removing ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setRemoving(null)}
          title={`Remove ${removing.displayName}`}
          description="They lose the ambassador page. Finished months still get paid, and their referrals keep earning."
          confirmLabel="Remove"
          destructive
          testId="ambassador-remove-dialog"
          onConfirm={(reason) => remove.mutateAsync({ a: removing, reason })}
          onStale={() => void list.refetch()}
        />
      ) : null}
    </>
  );
}

/** Sets a person's campus (a new ambassador has version 0). Reasoned and audited. */
function CampusDialog({
  person,
  onClose,
}: {
  person: Pick<AdminAmbassador, 'userId' | 'displayName' | 'version'> & {
    campus?: AdminAmbassador['campus'];
    active?: boolean;
  };
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const campuses = useQuery({
    queryKey: queryKeys.ambassadorCampuses,
    queryFn: () => adminApi.listAmbassadorCampuses(),
  });
  const [picked, setPicked] = useState<string | null>(null);
  const campusId = picked ?? person.campus?.id ?? campuses.data?.[0]?.id ?? '';
  const save = useMutation({
    mutationFn: (reason: string) =>
      adminApi.setAmbassador(person.userId, { campusId, reason, expectedVersion: person.version }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'ambassadors'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });
  return (
    <ReasonDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={
        person.active
          ? `Change ${person.displayName}’s campus`
          : `Make ${person.displayName} an ambassador`
      }
      description="They see the ambassador page in the app while the Campus ambassadors flag is on."
      confirmLabel={person.active ? 'Change campus' : 'Make an ambassador'}
      testId="ambassador-campus-dialog"
      onConfirm={(reason) => save.mutateAsync(reason)}
      onStale={() => void queryClient.invalidateQueries({ queryKey: ['admin', 'ambassadors'] })}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="ambassador-campus">Campus</Label>
        <Select
          id="ambassador-campus"
          value={campusId}
          onChange={(e) => setPicked(e.target.value)}
          data-testid="ambassador-campus">
          {(campuses.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>
    </ReasonDialog>
  );
}

/** Find a person (or arrive from their account page with ?add=<id>), then pick the campus. */
function AddAmbassador({ userId, onClose }: { userId: string | null; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string | null>(userId);
  const search = q.trim();
  const found = useQuery({
    queryKey: queryKeys.users({ q: search, limit: 10 }),
    queryFn: ({ signal }) => adminApi.listUsers({ q: search, limit: 10 }, { signal }),
    enabled: !picked && search.length >= 2,
  });
  const user = useQuery({
    queryKey: queryKeys.user(picked ?? ''),
    queryFn: () => adminApi.getUser(picked!),
    enabled: !!picked,
  });
  const existing = useQuery({
    queryKey: [...queryKeys.ambassadors(undefined), 'all'],
    queryFn: () => adminApi.listAmbassadors({ limit: 100 }),
    enabled: !!picked,
  });

  if (picked && user.data && existing.data) {
    const now = existing.data.data.find((a) => a.userId === picked);
    return (
      <CampusDialog
        person={
          now ?? {
            userId: picked,
            displayName: user.data.displayName ?? user.data.username ?? picked,
            version: 0,
          }
        }
        onClose={onClose}
      />
    );
  }
  const failed = user.error ?? existing.error;
  return (
    <Card data-testid="ambassador-find">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-text">Add an ambassador</h2>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
        {failed ? (
          <ErrorState
            error={failed}
            onRetry={() => setPicked(null)}
            testId="ambassador-find-error"
          />
        ) : picked ? (
          <LoadingRows rows={2} />
        ) : (
          <>
            <Label htmlFor="ambassador-search">Find the person</Label>
            <Input
              id="ambassador-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name, username or id"
              autoComplete="off"
              data-testid="ambassador-search"
            />
            {found.error ? (
              <ErrorState error={found.error} onRetry={() => void found.refetch()} />
            ) : found.data && !found.data.data.length ? (
              <p className="text-sm text-text-muted">Nobody matches “{search}”.</p>
            ) : (
              <ul className="divide-y divide-border">
                {(found.data?.data ?? []).map((u) => (
                  <li key={u.id} className="flex items-center justify-between py-2 text-sm">
                    <span className="text-text">
                      {u.displayName ?? u.id}{' '}
                      <span className="text-text-muted">{u.username ? `@${u.username}` : ''}</span>
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setPicked(u.id)}
                      data-testid={`ambassador-pick-${u.id}`}>
                      Choose
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

function MonthlyPay({ url }: { url: Url }) {
  const queryClient = useQueryClient();
  const me = useMe().data;
  const months = recentMonths();
  // The last finished month first: it's the one waiting.
  const month = url.values.month || months[1]!.key;
  const [approving, setApproving] = useState(false);
  const pay = useQuery({
    queryKey: queryKeys.ambassadorMonth(month),
    queryFn: () => adminApi.getAmbassadorMonth(month),
  });
  const approve = useMutation({
    mutationFn: (v: { reason: string; version: number }) =>
      adminApi.approveAmbassadorMonth(month, { reason: v.reason, expectedVersion: v.version }),
    onSuccess: (m) => {
      queryClient.setQueryData(queryKeys.ambassadorMonth(month), m);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'ledger'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });
  const m = pay.data;
  const mine = !!m && m.approvals.some((a) => a.admin.id === me?.id);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 self-start">
        <Label htmlFor="ambassador-month">Month</Label>
        <Select
          id="ambassador-month"
          value={month}
          onChange={(e) => url.update({ month: e.target.value })}
          data-testid="ambassador-month">
          {months.map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
            </option>
          ))}
        </Select>
      </div>
      {pay.isLoading ? (
        <LoadingRows rows={4} testId="ambassador-month-loading" />
      ) : pay.error || !m ? (
        <ErrorState
          error={pay.error}
          onRetry={() => void pay.refetch()}
          testId="ambassador-month-error"
        />
      ) : !m.periods.length ? (
        <Card>
          <EmptyState
            title={`No ambassadors in ${m.label}`}
            body="Nothing to approve."
            testId="ambassador-month-empty"
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-4" data-testid="ambassador-month-detail">
          <Card>
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold text-text">{m.label}</h2>
                  <Badge variant={MONTH_VARIANT[m.status]} data-testid="ambassador-month-status">
                    {MONTH_LABEL[m.status]}
                  </Badge>
                </div>
                <p
                  className="text-2xl font-semibold tabular-nums text-text"
                  data-testid="ambassador-month-total">
                  {formatKobo(m.total.amountKobo)}
                </p>
                <p className="text-sm text-text-muted" data-testid="ambassador-month-approvals">
                  {m.approvals.length} of {m.approvalsNeeded} approvals
                  {m.secondApprovalReason ? ` · ${m.secondApprovalReason}` : ''}
                  {m.payoutBatchLabel ? ` · ${m.payoutBatchLabel}` : ''}
                </p>
              </div>
              {m.status === 'awaiting_approval' && hasPermission(me, 'ambassadors.approve_pay') ? (
                mine ? (
                  <Badge variant="outline" data-testid="ambassador-month-needs-other">
                    A different admin gives the second approval
                  </Badge>
                ) : (
                  <Button onClick={() => setApproving(true)} data-testid="ambassador-month-approve">
                    Approve the month
                  </Button>
                )
              ) : null}
            </div>
            {m.approvals.length ? (
              <ol className="mt-4 divide-y divide-border border-t border-border text-sm">
                {m.approvals.map((a) => (
                  <li key={a.admin.id} className="flex flex-col gap-1 py-2">
                    <span className="text-text-muted">
                      {formatDateTime(a.at)} · {a.admin.name} ({ROLE_LABEL[a.admin.role]})
                    </span>
                    <span className="text-text">{a.reason}</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </Card>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-sm" data-testid="ambassador-month-table">
              <thead>
                <tr className="border-b border-border text-left text-text-muted">
                  {['Ambassador', 'Campus', 'Sign-ups', 'Verified', 'Base', 'Bonus', 'Total'].map(
                    (label, i) => (
                      <th
                        key={label}
                        scope="col"
                        className={`px-4 py-3 font-normal ${i > 1 ? 'text-right' : ''}`}>
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {m.periods.map(({ ambassador: a, period: p }) => (
                  <tr key={a.userId}>
                    <td className="px-4 py-3">
                      <Link to={`/users/${encodeURIComponent(a.userId)}`} className="font-medium">
                        {a.displayName}
                      </Link>
                      {p.note ? <p className="text-xs text-warning">{p.note}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-text">{p.campus.shortName}</td>
                    {[
                      p.signups,
                      p.verifiedSignups,
                      formatKobo(p.base.amountKobo),
                      formatKobo(p.bonus.amountKobo),
                      formatKobo(p.total.amountKobo),
                    ].map((v, i) => (
                      <td key={i} className="px-4 py-3 text-right tabular-nums text-text">
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
      {approving && m ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setApproving(false)}
          title={`Approve ${m.label}`}
          description={
            m.approvals.length + 1 < m.approvalsNeeded
              ? 'This is the first of two approvals. Nothing is paid until a different admin approves too.'
              : 'The money joins each ambassador’s earnings and goes out in the next weekly payout.'
          }
          confirmLabel={`Approve ${formatKobo(m.total.amountKobo)}`}
          typedConfirmation={m.label}
          testId="ambassador-month-dialog"
          onConfirm={(reason) => approve.mutateAsync({ reason, version: m.version })}
          onStale={() => void pay.refetch()}
        />
      ) : null}
    </div>
  );
}
