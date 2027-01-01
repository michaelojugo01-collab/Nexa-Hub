import type {
  AdminEarlyPayout,
  AdminEventOrganiser,
  AdminEventQueues,
  AdminEventReserve,
  AdminEventSummary,
  EventState,
} from '@nexa/api-contract';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { DataTable, tableKitFeatures } from '@/components/DataTable';
import { PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { money } from '@/lib/campaign-labels';
import { EVENT_LABEL, EVENT_VARIANT } from '@/lib/event-labels';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useUrlState } from '@/lib/url-state';
import { useMe } from '@/lib/use-me';

import { EarlyPayoutDialog, OrganiserDialog, ReserveDialog } from './EventDialogs';
import { NexaEventForm } from './NexaEventForm';

/**
 * R15 events: what waits for Nexa, organisers who may be paid early, early payouts and the
 * reserve behind them. Queues, amounts and who may act are all the server's.
 */
const PAGE_SIZE = 25;
const FILTERS = ['view', 'state', 'q', 'trusted'] as const;
type Url = ReturnType<typeof useUrlState<(typeof FILTERS)[number]>>;
type View = 'events' | 'waiting' | 'conflicts' | 'organisers' | 'early';

const TABS: { key: View; label: string; counts: (keyof AdminEventQueues)[] }[] = [
  { key: 'events', label: 'All events', counts: [] },
  { key: 'waiting', label: 'To decide', counts: ['review', 'changes', 'settle'] },
  { key: 'early', label: 'Early payouts', counts: ['early'] },
  { key: 'conflicts', label: 'Check-in conflicts', counts: ['conflicts'] },
  { key: 'organisers', label: 'Organisers', counts: [] },
];

function Reserve({ reserve: r, onEdit }: { reserve: AdminEventReserve; onEdit?: () => void }) {
  const item = (label: string, value: string, id: string) => (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums text-text" data-testid={`reserve-${id}`}>
        {value}
      </dd>
    </div>
  );
  return (
    <Card data-testid="events-reserve">
      <dl className="grid grid-cols-4 gap-4">
        {item('Reserve set aside', money(r.limit), 'limit')}
        {item('Left in the reserve', money(r.balance), 'balance')}
        {item('Paid early, event not settled', money(r.outstanding), 'outstanding')}
        {item('Owed to Nexa by organisers', money(r.owed), 'owed')}
      </dl>
      <div className="mt-4 flex items-center justify-between gap-4 border-t border-border pt-4">
        <p className="text-sm text-text-muted">
          If an event is cancelled after an early payout, buyers are refunded in full from this
          reserve, and the organiser owes it back.
        </p>
        {onEdit ? (
          <Button variant="secondary" size="sm" onClick={onEdit} data-testid="event-reserve-open">
            Change reserve
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

const paging = (
  url: Url,
  list: {
    data?: { nextCursor: string | null };
    isLoading: boolean;
    isFetching: boolean;
    error: unknown;
    refetch: () => unknown;
  },
) => ({
  isLoading: list.isLoading,
  isFetching: list.isFetching && !list.isLoading,
  error: list.error,
  onRetry: () => void list.refetch(),
  total: undefined,
  pageNumber: url.pageNumber,
  pageSize: PAGE_SIZE,
  hasNext: !!list.data?.nextCursor,
  onNext: () => {
    if (list.data?.nextCursor) url.nextPage(list.data.nextCursor);
  },
  onPrev: url.prevPage,
  hiddenColumns: url.hiddenColumns,
  onHiddenColumnsChange: url.setHiddenColumns,
});

/** Searches on Enter, so the address bar doesn't change with every letter. */
function Search({ url, label }: { url: Url; label: string }) {
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        const q = new FormData(e.currentTarget).get('q');
        url.update({ q: typeof q === 'string' ? q.trim() : null });
      }}>
      <Label htmlFor="events-search">{label}</Label>
      <Input
        key={url.values.q}
        id="events-search"
        name="q"
        type="search"
        defaultValue={url.values.q}
        placeholder="Press Enter to search"
        data-testid="events-search"
      />
    </form>
  );
}

const e = createColumnHelper<typeof tableKitFeatures, AdminEventSummary>();
const eventColumns = [
  e.accessor('title', {
    header: 'Event',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.title}</span>
        <span className="text-xs text-text-muted">{row.original.placeLabel}</span>
      </div>
    ),
  }),
  e.accessor('organiser', { header: 'Organiser' }),
  e.accessor('whenLabel', { header: 'When', cell: ({ getValue }) => getValue() ?? '—' }),
  e.accessor('state', {
    header: 'State',
    cell: ({ row }) => (
      <Badge variant={EVENT_VARIANT[row.original.state]}>{row.original.stateLabel}</Badge>
    ),
  }),
  e.accessor('salesLabel', { header: 'Sales', cell: ({ getValue }) => getValue() ?? '—' }),
  e.accessor('waitingFor', {
    header: 'Waiting for us',
    cell: ({ getValue }) =>
      getValue() ? <Badge variant="warning">{getValue()}</Badge> : <span>—</span>,
  }),
];
const EMPTY: Record<'events' | 'waiting' | 'conflicts', string> = {
  events: 'No events here',
  waiting: 'Nothing to decide',
  conflicts: 'No ticket was let in twice',
};

function Events({ url, view }: { url: Url; view: 'events' | 'waiting' | 'conflicts' }) {
  const navigate = useNavigate();
  const query = {
    state: (url.values.state || undefined) as EventState | undefined,
    waiting: view === 'waiting' || undefined,
    conflicts: view === 'conflicts' || undefined,
    q: url.values.q || undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.events(query),
    queryFn: ({ signal }) => adminApi.listEvents(query, { signal }),
    placeholderData: keepPreviousData,
  });
  return (
    <DataTable
      testId="events-table"
      columns={eventColumns}
      data={list.data?.data}
      getRowId={(r) => r.id}
      {...paging(url, list)}
      filtered={!!(url.values.state || url.values.q)}
      onClearFilters={() => url.update({ state: null, q: null })}
      emptyTitle={EMPTY[view]}
      onRowClick={(r) =>
        navigate(
          `/events/${encodeURIComponent(r.id)}${view === 'conflicts' ? '?conflicts=true' : ''}`,
        )
      }
      toolbar={
        <div className="flex gap-3">
          <Search url={url} label="Title" />
          <div className="flex flex-col gap-1">
            <Label htmlFor="events-state">State</Label>
            <Select
              id="events-state"
              value={url.values.state}
              onChange={(ev) => url.update({ state: ev.target.value || null })}
              data-testid="events-filter-state">
              <option value="">All</option>
              {Object.entries(EVENT_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      }
    />
  );
}

const o = createColumnHelper<typeof tableKitFeatures, AdminEventOrganiser>();
const organiserColumns = [
  o.accessor('name', { header: 'Organiser', enableHiding: false }),
  o.accessor('eventsLabel', { header: 'Events' }),
  o.accessor('trusted', {
    header: 'Early payouts',
    cell: ({ row }) => (
      <div className="flex flex-col items-start gap-1">
        <Badge variant={row.original.trusted ? 'success' : 'neutral'}>
          {row.original.trusted ? 'Trusted' : 'Not trusted'}
        </Badge>
        <span className="text-xs text-text-muted">{row.original.modeLabel}</span>
      </div>
    ),
  }),
  o.accessor((r) => money(r.cap), {
    id: 'cap',
    header: 'Most at once',
    cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
  }),
  o.accessor((r) => money(r.owed), {
    id: 'owed',
    header: 'Owes Nexa',
    cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
  }),
];

function Organisers({ url, canDecide }: { url: Url; canDecide: boolean }) {
  const [open, setOpen] = useState<AdminEventOrganiser | null>(null);
  const query = {
    trusted: url.values.trusted ? url.values.trusted === 'true' : undefined,
    q: url.values.q || undefined,
    cursor: url.cursor,
    limit: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: queryKeys.eventOrganisers(query),
    queryFn: ({ signal }) => adminApi.listEventOrganisers(query, { signal }),
  });
  return (
    <>
      <DataTable
        testId="event-organisers-table"
        columns={organiserColumns}
        data={list.data?.data}
        getRowId={(r) => r.userId}
        {...paging(url, list)}
        filtered={!!(url.values.trusted || url.values.q)}
        onClearFilters={() => url.update({ trusted: null, q: null })}
        emptyTitle="No organisers here"
        onRowClick={setOpen}
        toolbar={
          <div className="flex gap-3">
            <Search url={url} label="Name" />
            <div className="flex flex-col gap-1">
              <Label htmlFor="organisers-trusted">Early payouts</Label>
              <Select
                id="organisers-trusted"
                value={url.values.trusted}
                onChange={(ev) => url.update({ trusted: ev.target.value || null })}
                data-testid="organisers-filter-trusted">
                <option value="">All</option>
                <option value="true">Trusted</option>
                <option value="false">Not trusted</option>
              </Select>
            </div>
          </div>
        }
      />
      {open ? (
        <OrganiserDialog organiser={open} canDecide={canDecide} onClose={() => setOpen(null)} />
      ) : null}
    </>
  );
}

const EARLY_VARIANT = { waiting: 'warning', paid: 'success', refused: 'neutral' } as const;
const p = createColumnHelper<typeof tableKitFeatures, AdminEarlyPayout>();
const earlyColumns = [
  p.accessor('eventTitle', {
    header: 'Event',
    enableHiding: false,
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.eventTitle}</span>
        <span className="text-xs text-text-muted">{row.original.organiser}</span>
      </div>
    ),
  }),
  p.accessor((r) => money(r.amount), {
    id: 'amount',
    header: 'Asked for',
    cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
  }),
  p.accessor((r) => money(r.net), {
    id: 'net',
    header: 'Their share of sales',
    cell: ({ getValue }) => <span className="tabular-nums">{getValue()}</span>,
  }),
  p.accessor('state', {
    header: 'State',
    cell: ({ row }) => (
      <Badge variant={EARLY_VARIANT[row.original.state]}>{row.original.stateLabel}</Badge>
    ),
  }),
  p.accessor((r) => r.approvals.map((a) => a.name).join(', '), {
    id: 'approvals',
    header: 'Approved by',
    cell: ({ row, getValue }) => getValue() || (row.original.approvalsNeeded ? 'Nobody yet' : '—'),
  }),
  p.accessor('requestedAt', {
    header: 'Asked',
    cell: ({ getValue }) => formatDateTime(getValue()),
  }),
];

function EarlyPayouts({ url }: { url: Url }) {
  const [open, setOpen] = useState<AdminEarlyPayout | null>(null);
  const query = { cursor: url.cursor, limit: PAGE_SIZE };
  const list = useQuery({
    queryKey: queryKeys.earlyPayouts(query),
    queryFn: ({ signal }) => adminApi.listEarlyPayouts(query, { signal }),
  });
  return (
    <>
      <DataTable
        testId="early-payouts-table"
        columns={earlyColumns}
        data={list.data?.data}
        getRowId={(r) => r.id}
        {...paging(url, list)}
        filtered={false}
        emptyTitle="No early payouts yet"
        onRowClick={setOpen}
      />
      {open ? <EarlyPayoutDialog payout={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/** /events (`?view=waiting|early|conflicts|organisers`). */
export function EventsPage() {
  const url = useUrlState(FILTERS);
  const me = useMe().data;
  const [creating, setCreating] = useState(false);
  const [settingReserve, setSettingReserve] = useState(false);
  const view = TABS.find((t) => t.key === url.values.view)?.key ?? 'events';
  const overview = useQuery({
    queryKey: queryKeys.events({ overview: true }),
    queryFn: ({ signal }) => adminApi.listEvents({ limit: 10 }, { signal }),
  });
  const queues = overview.data?.queues;
  const canCreate = hasPermission(me, 'events.create');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Events"
        description="Ticket money is held until the event is over and the time for problems has passed. Nexa decides new events, changes to live ones and bigger early payouts."
        actions={
          canCreate ? (
            <Button onClick={() => setCreating(true)} data-testid="events-create">
              <Plus aria-hidden className="h-4 w-4" /> New Nexa event
            </Button>
          ) : null
        }
      />
      {overview.data ? (
        <Reserve
          reserve={overview.data.reserve}
          onEdit={hasPermission(me, 'events.reserve') ? () => setSettingReserve(true) : undefined}
        />
      ) : null}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Events">
        {TABS.map((t) => {
          // How many things wait in this tab: a count of queues, never of money.
          const waiting = queues ? t.counts.reduce((n, key) => n + queues[key], 0) : 0;
          return (
            <Button
              key={t.key}
              role="tab"
              aria-selected={view === t.key}
              size="sm"
              variant={view === t.key ? 'primary' : 'secondary'}
              onClick={() =>
                url.update({
                  view: t.key === 'events' ? null : t.key,
                  state: null,
                  q: null,
                  trusted: null,
                })
              }
              data-testid={`events-tab-${t.key}`}>
              {t.label}
              {waiting ? ` (${waiting})` : ''}
            </Button>
          );
        })}
      </div>
      {view === 'organisers' ? (
        <Organisers url={url} canDecide={hasPermission(me, 'events.money')} />
      ) : view === 'early' ? (
        <EarlyPayouts url={url} />
      ) : (
        <Events key={view} url={url} view={view} />
      )}
      {settingReserve && overview.data ? (
        <ReserveDialog reserve={overview.data.reserve} onClose={() => setSettingReserve(false)} />
      ) : null}
      {canCreate && creating ? (
        <Dialog open onOpenChange={(open) => !open && setCreating(false)}>
          <DialogContent
            title="New Nexa event"
            description="Someone else has to approve it before tickets go on sale."
            testId="nexa-event-dialog">
            <NexaEventForm onClose={() => setCreating(false)} />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
