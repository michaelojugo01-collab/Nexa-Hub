import type { AdminEvent, AdminEventActions } from '@nexa/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { adminApi } from '@/lib/api';
import { money } from '@/lib/campaign-labels';
import { EVENT_VARIANT, refreshEvents } from '@/lib/event-labels';
import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { useUrlState } from '@/lib/url-state';
import { useMe } from '@/lib/use-me';

import { OrganiserDialog } from './EventDialogs';

type Action = keyof AdminEventActions;
type Choice = {
  /** The address of the action in the API. */
  path: Parameters<typeof adminApi.actOnEvent>[1];
  label: string;
  description: string;
  /** What people will read, when the action needs words for them. */
  note?: string;
  destructive?: boolean;
  secondary?: boolean;
};
const ACTIONS: Record<Action, Choice> = {
  approve: { path: 'approve', label: 'Approve', description: 'Tickets go on sale now.' },
  changes: {
    path: 'changes',
    label: 'Ask for changes',
    description: 'It goes back to the organiser as a draft, with your note.',
    note: 'What the organiser reads',
    secondary: true,
  },
  reject: {
    path: 'reject',
    label: 'Reject',
    description: 'It can’t go on sale. The organiser reads your note.',
    note: 'What the organiser reads',
    destructive: true,
  },
  approveChange: {
    path: 'approve-change',
    label: 'Approve the change',
    description: 'The event page changes now, and everyone with a ticket is told.',
  },
  rejectChange: {
    path: 'reject-change',
    label: 'Refuse the change',
    description: 'The event stays as it is.',
    note: 'What the organiser reads',
    secondary: true,
  },
  settle: {
    path: 'settle',
    label: 'Pay out',
    description:
      'No guest was checked in, so the money was kept. Pay it out only if you’re sure the event happened.',
  },
  resume: { path: 'resume', label: 'Resume sales', description: 'People can buy again.' },
  pause: {
    path: 'pause',
    label: 'Pause sales',
    description: 'Nobody can buy until Nexa resumes sales. Tickets already sold stay good.',
    secondary: true,
  },
  cancel: {
    path: 'cancel',
    label: 'Cancel event',
    description:
      'Every ticket is refunded in full, with Nexa’s fee, and stops working. Everyone is told. This can’t be undone.',
    note: 'What guests and the organiser read',
    destructive: true,
  },
};

const row = (label: string, value: ReactNode, testId?: string) => (
  <div className="flex justify-between gap-4 py-2">
    <dt className="text-text-muted">{label}</dt>
    <dd className="text-right text-text" data-testid={testId}>
      {value}
    </dd>
  </div>
);

/** /events/:id: what guests see, why it is here, the money, the door, and Nexa's decision. */
export function EventDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const me = useMe().data;
  const [action, setAction] = useState<Action | null>(null);
  const [showTrust, setShowTrust] = useState(false);
  const one = useQuery({ queryKey: queryKeys.event(id), queryFn: () => adminApi.getEvent(id) });
  const act = useMutation({
    mutationFn: (v: { path: Choice['path']; reason: string; note: string; version: number }) =>
      adminApi.actOnEvent(id, v.path, {
        reason: v.reason,
        expectedVersion: v.version,
        ...(v.note ? { ownerNote: v.note } : {}),
      }),
    onSuccess: (e) => {
      queryClient.setQueryData(queryKeys.event(id), e);
      refreshEvents(queryClient);
    },
  });
  if (one.isLoading) return <LoadingRows testId="event-loading" />;
  if (one.error || !one.data) {
    return <ErrorState error={one.error} onRetry={() => void one.refetch()} testId="event-error" />;
  }
  const e = one.data;
  const chosen = action ? ACTIONS[action] : null;
  const why = [...e.reviewReasons, ...e.screeningHits.map((w) => `Uses the word “${w}”`)];
  return (
    <div className="flex flex-col gap-6" data-testid="event-detail">
      <Link to="/events" className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Events
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">{e.title}</h1>
            <Badge variant={EVENT_VARIANT[e.state]} data-testid="event-state">
              {e.stateLabel}
            </Badge>
          </div>
          <p className="text-sm text-text-muted">
            By {e.organiser} · {e.category} · {e.whenLabel ?? 'No date yet'}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {(Object.keys(ACTIONS) as Action[])
            .filter((a) => e.can[a])
            .map((a) => (
              <Button
                key={a}
                variant={ACTIONS[a].destructive || ACTIONS[a].secondary ? 'secondary' : 'primary'}
                onClick={() => setAction(a)}
                data-testid={`event-${ACTIONS[a].path}`}>
                {ACTIONS[a].label}
              </Button>
            ))}
        </div>
      </div>
      {e.state === 'in_review' && e.proposedBy && e.proposedBy.id === me?.id ? (
        <Card className="bg-surface-muted" data-testid="event-own-proposal">
          <p className="text-sm text-text">You created this, so someone else has to approve it.</p>
        </Card>
      ) : null}
      {e.pendingChange ? (
        <Card data-testid="event-pending-change">
          <h2 className="mb-2 font-medium text-text">The organiser wants to change this</h2>
          <dl className="divide-y divide-border text-sm">
            {e.pendingChange.title ? row('New title', e.pendingChange.title) : null}
            {e.pendingChange.venueLabel ? row('New place', e.pendingChange.venueLabel) : null}
          </dl>
        </Card>
      ) : null}
      {e.state === 'in_review' && why.length ? (
        <Card data-testid="event-why">
          <h2 className="mb-2 font-medium text-text">Why Nexa checks this one</h2>
          <ul className="list-disc pl-5 text-sm text-text">
            {why.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Card>
      ) : null}
      <div className="grid grid-cols-2 items-start gap-4">
        <Card>
          <h2 className="mb-3 font-medium text-text">What people see</h2>
          {e.coverUrl ? (
            <img
              src={e.coverUrl}
              alt={`Cover of ${e.title}`}
              className="mb-3 aspect-video w-full rounded-md bg-surface-muted object-cover"
            />
          ) : null}
          <p className="mb-3 whitespace-pre-line text-sm text-text">{e.description}</p>
          <dl className="divide-y divide-border text-sm">
            {row('Where', e.placeLabel)}
            {/* Only the site, never the link: it is for ticket holders. */}
            {e.onlineHost ? row('Joins on', e.onlineHost, 'event-online-host') : null}
            {row('Refunds', e.refundPolicy ?? '—')}
            {row('Age', e.minimumAge ? `${e.minimumAge} and over` : 'Everyone')}
            {row('Places', e.capacity ?? 'No limit')}
            {row('Questions for guests', e.questions.join(' · ') || 'None')}
          </dl>
        </Card>
        <div className="flex flex-col gap-4">
          <Money event={e} />
          <Card>
            <h2 className="mb-2 font-medium text-text">Tickets</h2>
            <dl className="divide-y divide-border text-sm" data-testid="event-tiers">
              {e.tiers.map((t) => (
                <div key={t.name} className="flex justify-between gap-4 py-2">
                  <dt className="text-text">
                    {t.name} <span className="text-text-muted">· {t.priceLabel}</span>
                  </dt>
                  <dd className="tabular-nums text-text">{t.label} sold</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card>
            <h2 className="mb-2 font-medium text-text">People</h2>
            <dl className="divide-y divide-border text-sm">
              {row(
                'Organiser',
                e.organiserUserId && me?.sections.includes('users') ? (
                  <Link
                    to={`/users/${encodeURIComponent(e.organiserUserId)}`}
                    className="text-accent">
                    {e.organiser}
                  </Link>
                ) : (
                  e.organiser
                ),
              )}
              {e.trust
                ? row(
                    'Early payouts',
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowTrust(true)}
                      data-testid="event-trust">
                      {e.trust.trusted ? 'Trusted' : 'Not trusted'}: see why
                    </Button>,
                  )
                : null}
              {e.proposedBy
                ? row('Created by', `${e.proposedBy.name} (${ROLE_LABEL[e.proposedBy.role]})`)
                : null}
              {row('Open refund cases', e.openReports, 'event-open-cases')}
              {e.reviewNote ? row('Our note to them', e.reviewNote) : null}
            </dl>
          </Card>
        </div>
      </div>
      <CheckIns id={e.id} />
      {e.updates.length ? (
        <Card data-testid="event-updates">
          <h2 className="mb-2 font-medium text-text">Messages to guests</h2>
          <ul className="divide-y divide-border text-sm">
            {e.updates.map((u) => (
              <li key={u.id} className="flex flex-col gap-1 py-2">
                <span className="font-medium text-text">{u.title}</span>
                <span className="whitespace-pre-line text-text">{u.message}</span>
                <span className="text-xs text-text-muted">{formatDateTime(u.at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {showTrust && e.trust ? (
        <OrganiserDialog
          organiser={e.trust}
          canDecide={!!me?.permissions.includes('events.money')}
          onClose={() => setShowTrust(false)}
        />
      ) : null}
      {chosen ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && setAction(null)}
          title={`${chosen.label}: ${e.title}`}
          description={chosen.description}
          confirmLabel={chosen.label}
          destructive={chosen.destructive}
          typedConfirmation={action === 'cancel' ? e.title : undefined}
          note={
            chosen.note
              ? { label: chosen.note, placeholder: 'Say it plainly.', min: 10, max: 500 }
              : undefined
          }
          testId="event-action"
          onConfirm={(reason, note) =>
            act.mutateAsync({ path: chosen.path, reason, note, version: e.version })
          }
          onStale={() => void one.refetch()}
        />
      ) : null}
    </div>
  );
}

/** Ticket money and settlement: every figure and sentence is the server's. */
function Money({ event: e }: { event: AdminEvent }) {
  return (
    <Card data-testid="event-money">
      <h2 className="mb-2 font-medium text-text">Money</h2>
      <p className="mb-2 text-sm text-text" data-testid="event-settlement">
        {e.statement.label}
      </p>
      <dl className="divide-y divide-border text-sm tabular-nums">
        {row('Ticket sales', money(e.gross))}
        {row('Refunded', money(e.refunds), 'event-refunds')}
        {row('Nexa’s fee', money(e.fee))}
        {row('Organiser’s share', money(e.net), 'event-net')}
        {row('Held for now', money(e.held), 'event-held')}
        {row('Paid early', money(e.early), 'event-early')}
        {row(
          e.statement.state === 'settled' ? 'Paid out' : 'To pay out if nothing changes',
          money(e.statement.paid),
        )}
        {e.statement.releasesAt
          ? row('Paid out from', formatDateTime(e.statement.releasesAt))
          : null}
      </dl>
    </Card>
  );
}

const OUTCOME = {
  valid: 'success',
  already_used: 'warning',
  revoked: 'error',
  wrong_event: 'error',
  invalid: 'error',
} as const;

/** Every scan, or only tickets let in on two phones, side by side. */
function CheckIns({ id }: { id: string }) {
  const url = useUrlState(['conflicts'] as const);
  const conflicts = url.values.conflicts === 'true';
  const query = { conflicts: conflicts || undefined, cursor: url.cursor, limit: 50 };
  const scans = useQuery({
    queryKey: queryKeys.eventCheckIns(id, query),
    queryFn: ({ signal }) => adminApi.listEventCheckIns(id, query, { signal }),
  });
  return (
    <Card data-testid="event-check-ins">
      <div className="mb-2 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-medium text-text">At the door</h2>
          <p className="text-sm text-text-muted" data-testid="event-check-in-label">
            {scans.data?.label ?? ' '}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-text">
          <input
            type="checkbox"
            checked={conflicts}
            onChange={(ev) => url.update({ conflicts: ev.target.checked ? 'true' : null })}
            data-testid="event-check-ins-conflicts"
          />
          Only tickets let in twice{scans.data?.conflicts ? ` (${scans.data.conflicts})` : ''}
        </label>
      </div>
      {scans.data ? (
        scans.data.data.length ? (
          <table className="w-full text-left text-sm">
            <thead className="text-text-muted">
              <tr>
                {['When', 'Guest', 'Ticket', 'Phone', 'Result'].map((h) => (
                  <th key={h} scope="col" className="py-2 pr-4 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {scans.data.data.map((s) => (
                <tr key={s.id} data-testid="event-scan">
                  <td className="py-2 pr-4 text-text">{formatDateTime(s.at)}</td>
                  <td className="py-2 pr-4 text-text">{s.name}</td>
                  <td className="py-2 pr-4 text-text">
                    {s.ticketCode}
                    <span className="block text-xs text-text-muted">{s.ticketTypeName}</span>
                  </td>
                  <td className="py-2 pr-4 text-text">
                    {s.device}
                    <span className="block text-xs text-text-muted">
                      {s.by}
                      {s.method === 'manual' ? ', found by name' : ''}
                    </span>
                  </td>
                  <td className="py-2">
                    <Badge variant={OUTCOME[s.outcome]}>{s.outcomeLabel}</Badge>
                    {s.conflict ? (
                      <span className="block text-xs text-text-muted">
                        {s.note ?? 'Two phones let this ticket in'}
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-text-muted">
            {conflicts ? 'No ticket was let in twice.' : 'Nobody has been scanned yet.'}
          </p>
        )
      ) : scans.error ? (
        <ErrorState error={scans.error} onRetry={() => void scans.refetch()} />
      ) : (
        <LoadingRows rows={3} />
      )}
      {scans.data && (scans.data.nextCursor || url.pageNumber > 1) ? (
        <div className="mt-3 flex justify-end gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={url.pageNumber === 1}
            onClick={url.prevPage}>
            Newer
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!scans.data.nextCursor}
            onClick={() => scans.data.nextCursor && url.nextPage(scans.data.nextCursor)}>
            Older
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
