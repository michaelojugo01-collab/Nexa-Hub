import type {
  LedgerAccountKey,
  LedgerEntriesQuery,
  LedgerPosting,
  LedgerPostingKind,
  OrderType,
} from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowLeft, CheckCircle2, XCircle } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { ErrorState, LoadingRows, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';

const PAGE_SIZE = 50;
const FILTERS = [
  'account',
  'sellerId',
  'orderId',
  'payoutId',
  'adjustmentId',
  'kind',
  'from',
  'to',
] as const;

export const KIND_LABEL: Record<LedgerPostingKind, string> = {
  sale: 'Sale',
  tip: 'Tip',
  subscription: 'Membership payment',
  release: 'Hold period ended',
  hold: 'Held',
  hold_release: 'Hold released',
  refund: 'Refund',
  reversal: 'Chargeback lost',
  payout_sent: 'Payout sent',
  payout_paid: 'Payout paid',
  adjustment: 'Adjustment',
  referral: 'Referral commission',
  ambassador: 'Ambassador pay',
  airdrop: 'Airdrop',
  campaign_funding: 'Campaign funded',
  campaign: 'Campaign pay',
  campaign_refund: 'Campaign refund',
  ticket: 'Ticket sale',
  ticket_refund: 'Ticket refund',
  event_early_payout: 'Early event payout',
  event_cover: 'Event reserve used',
  event_recovery: 'Event reserve paid back',
  event_reserve: 'Event reserve changed',
};

/** R1: what kind of order a posting came from. */
const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  product: 'Product order',
  bundle: 'Bundle order',
  tip: 'Tip',
  subscription: 'Membership payment',
  physical: 'Physical order',
  campaign: 'Campaign budget',
  service: 'Service order',
  ticket: 'Event tickets',
};

/** The accounts' names (the server's), for lines that only carry the key. */
function useAccountNames() {
  const accounts = useQuery({
    queryKey: queryKeys.ledgerAccounts(undefined),
    queryFn: ({ signal }) => adminApi.ledgerAccounts({}, { signal }),
  });
  const names = new Map(accounts.data?.data.map((a) => [a.key, a.name]));
  return (key: LedgerAccountKey) => names.get(key) ?? key;
}

/** Debit and credit lines of one posting, as the server sent them. */
export function PostingLines({
  posting,
  name,
}: {
  posting: LedgerPosting;
  name: (k: LedgerAccountKey) => string;
}) {
  return (
    <table className="w-full text-sm" data-testid={`posting-lines-${posting.id}`}>
      <thead className="text-left text-text-muted">
        <tr>
          <th className="py-1 font-normal">Account</th>
          <th className="py-1 font-normal">Seller</th>
          <th className="py-1 text-right font-normal">Debit</th>
          <th className="py-1 text-right font-normal">Credit</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {posting.lines.map((l, i) => (
          <tr key={i}>
            <td className="py-1 text-text">{name(l.account)}</td>
            <td className="py-1 text-text-muted">{l.seller?.name ?? '—'}</td>
            <td className="py-1 text-right tabular-nums text-text">
              {l.debit ? formatKobo(l.debit.amountKobo) : ''}
            </td>
            <td className="py-1 text-right tabular-nums text-text">
              {l.credit ? formatKobo(l.credit.amountKobo) : ''}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Lagos day bounds for the date filters (the server compares instants). */
const dayStart = (d: string) => (d ? `${d}T00:00:00+01:00` : undefined);
const dayEnd = (d: string) => (d ? `${d}T23:59:59.999+01:00` : undefined);

/** F12 Part C: the ledger, read only. Nothing here changes it; adjustments go through two people. */
export function LedgerPage() {
  const url = useUrlState(FILTERS);
  const navigate = useNavigate();
  const v = url.values;
  const name = useAccountNames();
  const accounts = useQuery({
    queryKey: queryKeys.ledgerAccounts(v.sellerId || undefined),
    queryFn: ({ signal }) =>
      adminApi.ledgerAccounts({ sellerId: v.sellerId || undefined }, { signal }),
    placeholderData: keepPreviousData,
  });
  const query: LedgerEntriesQuery = {
    account: (v.account || undefined) as LedgerAccountKey | undefined,
    sellerId: v.sellerId || undefined,
    orderId: v.orderId || undefined,
    payoutId: v.payoutId || undefined,
    adjustmentId: v.adjustmentId || undefined,
    kind: (v.kind || undefined) as LedgerPostingKind | undefined,
    from: dayStart(v.from),
    to: dayEnd(v.to),
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const entries = useQuery({
    queryKey: queryKeys.ledgerEntries(query),
    queryFn: ({ signal }) => adminApi.ledgerEntries(query, { signal }),
    placeholderData: keepPreviousData,
  });
  const showBalance = entries.data?.data.some((p) => p.balanceAfter);

  const h = createColumnHelper<typeof tableKitFeatures, LedgerPosting>();
  const columns = [
    h.accessor('at', {
      header: 'When',
      enableHiding: false,
      cell: ({ getValue }) => formatDateTime(getValue()),
    }),
    h.accessor('kind', {
      header: 'Type',
      cell: ({ getValue }) => <Badge>{KIND_LABEL[getValue()]}</Badge>,
    }),
    h.accessor('description', { header: 'Description' }),
    h.display({
      id: 'lines',
      header: 'Lines',
      cell: ({ row }) => <PostingLines posting={row.original} name={name} />,
    }),
    ...(showBalance
      ? [
          h.accessor((p) => p.balanceAfter?.amountKobo ?? null, {
            id: 'balance',
            header: 'Balance after',
            cell: ({ getValue }) => {
              const b = getValue();
              return <span className="tabular-nums">{b === null ? '—' : formatKobo(b)}</span>;
            },
          }),
        ]
      : []),
  ];

  const text = (key: (typeof FILTERS)[number], label: string, placeholder: string) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`ledger-${key}`}>{label}</Label>
      <Input
        id={`ledger-${key}`}
        key={`${key}-${v[key]}`}
        defaultValue={v[key]}
        placeholder={placeholder}
        className="w-36"
        onBlur={(e) => url.update({ [key]: e.target.value.trim() || null })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') url.update({ [key]: e.currentTarget.value.trim() || null });
        }}
        data-testid={`ledger-filter-${key}`}
      />
    </div>
  );

  return (
    <>
      <PageHeader
        title="Ledger"
        description="Every money movement as double-entry postings. Read only: corrections are adjustments, proposed and approved by two people."
      />
      {accounts.error ? (
        <ErrorState
          error={accounts.error}
          onRetry={() => void accounts.refetch()}
          testId="ledger-accounts-error"
        />
      ) : accounts.isLoading || !accounts.data ? (
        <LoadingRows rows={3} testId="ledger-accounts-loading" />
      ) : (
        <div className="flex flex-col gap-2">
          <div
            className="flex items-center gap-2 text-sm text-text-muted"
            data-testid="ledger-totals">
            {accounts.data.totals.balanced ? (
              <CheckCircle2 aria-hidden className="h-4 w-4 text-success" />
            ) : (
              <XCircle aria-hidden className="h-4 w-4 text-error" />
            )}
            <span>
              {accounts.data.totals.balanced ? 'Balanced' : 'NOT balanced'}: debits{' '}
              {formatKobo(accounts.data.totals.debits.amountKobo)}, credits{' '}
              {formatKobo(accounts.data.totals.credits.amountKobo)} · as of{' '}
              {formatDateTime(accounts.data.asOf)}
              {accounts.data.seller ? ` · ${accounts.data.seller.name} only` : ''}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-3" data-testid="ledger-accounts">
            {accounts.data.data.map((a) => (
              <button
                key={a.key}
                type="button"
                onClick={() => url.update({ account: v.account === a.key ? null : a.key })}
                aria-pressed={v.account === a.key}
                className="text-left"
                data-testid={`ledger-account-${a.key}`}>
                <Card
                  className={
                    v.account === a.key ? 'h-full border-accent' : 'h-full hover:bg-surface-muted'
                  }>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-text">{a.name}</span>
                    {!a.inUse ? <Badge variant="outline">Not used yet</Badge> : null}
                  </div>
                  <p
                    className="mt-1 text-lg font-semibold tabular-nums text-text"
                    data-testid={`ledger-balance-${a.key}`}>
                    {formatKobo(a.balance.amountKobo)}
                  </p>
                  <p className="text-xs text-text-muted">{a.description}</p>
                </Card>
              </button>
            ))}
          </div>
        </div>
      )}
      <DataTable
        testId="ledger-table"
        columns={columns}
        data={entries.data?.data}
        getRowId={(p) => p.id}
        isLoading={entries.isLoading}
        isFetching={entries.isFetching && !entries.isLoading}
        error={entries.error}
        onRetry={() => void entries.refetch()}
        total={entries.data?.total}
        pageNumber={url.pageNumber}
        pageSize={PAGE_SIZE}
        hasNext={!!entries.data?.nextCursor}
        onNext={() => entries.data?.nextCursor && url.nextPage(entries.data.nextCursor)}
        onPrev={url.prevPage}
        hiddenColumns={url.hiddenColumns}
        onHiddenColumnsChange={url.setHiddenColumns}
        filtered={FILTERS.some((k) => !!v[k])}
        emptyTitle="No postings match"
        onClearFilters={() => url.update(Object.fromEntries(FILTERS.map((k) => [k, null])))}
        onRowClick={(p) => navigate(`/ledger/${encodeURIComponent(p.id)}`)}
        toolbar={
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="ledger-kind">Type</Label>
              <Select
                id="ledger-kind"
                value={v.kind}
                onChange={(e) => url.update({ kind: e.target.value || null })}
                data-testid="ledger-filter-kind">
                <option value="">All</option>
                {Object.entries(KIND_LABEL).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            {text('sellerId', 'Seller ID', 'usr_…')}
            {text('orderId', 'Order', 'ord_…')}
            {text('payoutId', 'Payout', 'pyt_…')}
            {text('adjustmentId', 'Adjustment', 'adj_…')}
            <div className="flex flex-col gap-1">
              <Label htmlFor="ledger-from">From</Label>
              <Input
                id="ledger-from"
                type="date"
                value={v.from}
                onChange={(e) => url.update({ from: e.target.value || null })}
                data-testid="ledger-filter-from"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="ledger-to">To</Label>
              <Input
                id="ledger-to"
                type="date"
                value={v.to}
                onChange={(e) => url.update({ to: e.target.value || null })}
                data-testid="ledger-filter-to"
              />
            </div>
          </>
        }
      />
    </>
  );
}

export function LedgerPostingPage() {
  const { id = '' } = useParams();
  const name = useAccountNames();
  const posting = useQuery({
    queryKey: queryKeys.ledgerEntry(id),
    queryFn: () => adminApi.ledgerEntry(id),
  });
  if (posting.isLoading) return <LoadingRows testId="posting-loading" />;
  if (posting.error || !posting.data) {
    return (
      <ErrorState
        error={posting.error}
        onRetry={() => void posting.refetch()}
        testId="posting-error"
      />
    );
  }
  const p = posting.data;
  const refs: [string, string | null, string][] = [
    ['Order', p.refs.orderId, `/ledger?orderId=${encodeURIComponent(p.refs.orderId ?? '')}`],
    ['Payout', p.refs.payoutId, `/payouts/${encodeURIComponent(p.refs.payoutId ?? '')}`],
    [
      'Adjustment',
      p.refs.adjustmentId,
      `/adjustments/${encodeURIComponent(p.refs.adjustmentId ?? '')}`,
    ],
  ];
  return (
    <div className="flex flex-col gap-6" data-testid="posting-detail">
      <Link to="/ledger" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Ledger
      </Link>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold text-text">{p.description}</h1>
          <Badge>{KIND_LABEL[p.kind]}</Badge>
        </div>
        <p className="text-sm text-text-muted">{formatDateTime(p.at)}</p>
      </div>
      <Card>
        <PostingLines posting={p} name={name} />
      </Card>
      {p.order ? (
        <Card data-testid="posting-order">
          <div className="flex flex-col gap-2 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-medium text-text">{p.order.title}</span>
              <Badge data-testid="posting-order-type">{ORDER_TYPE_LABEL[p.order.type]}</Badge>
            </div>
            {p.order.type === 'tip' ? null : (
              <span className="text-text-muted">{p.order.storeName}</span>
            )}
            {p.order.bundle ? (
              <ul className="list-disc pl-5 text-text" data-testid="posting-order-items">
                {p.order.bundle.items.map((item) => (
                  <li key={item.productId}>
                    {item.title}
                    <span className="text-text-muted">
                      {' '}
                      · {item.typeName}
                      {item.alreadyOwned ? ' · already owned' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </Card>
      ) : null}
      <Card>
        <dl className="divide-y divide-border text-sm">
          <div className="flex justify-between py-2">
            <dt className="text-text-muted">Idempotency key</dt>
            <dd className="font-mono text-text" data-testid="posting-key">
              {p.idempotencyKey}
            </dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="text-text-muted">Posting ID</dt>
            <dd className="font-mono text-text">{p.id}</dd>
          </div>
          {refs
            .filter(([, value]) => value)
            .map(([label, value, to]) => (
              <div key={label} className="flex justify-between py-2">
                <dt className="text-text-muted">{label}</dt>
                <dd>
                  <Link to={to} className="text-accent">
                    {value}
                  </Link>
                </dd>
              </div>
            ))}
        </dl>
      </Card>
    </div>
  );
}
