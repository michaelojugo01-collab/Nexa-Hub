import type { AdminEarlyPayout, AdminEventOrganiser, AdminEventReserve } from '@nexa/api-contract';
import { useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { ReasonDialog } from '@/components/ReasonDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { money } from '@/lib/campaign-labels';
import { refreshEvents } from '@/lib/event-labels';
import { formatDateTime } from '@/lib/format';
import { nairaTextToKobo } from '@/lib/naira';

/** What Nexa sets aside behind early payouts (super-admin). The server checks the amount. */
export function ReserveDialog({
  reserve: r,
  onClose,
}: {
  reserve: AdminEventReserve;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState('');
  return (
    <ReasonDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Reserve for early payouts"
      description={`It is ${money(r.limit)} now. It has to cover everything paid out early: ${money(r.outstanding)}.`}
      confirmLabel="Save reserve"
      testId="event-reserve"
      onConfirm={async (reason) => {
        await adminApi.setEventReserve({
          // Not an amount: the server says so in the dialog.
          limit: { amountKobo: nairaTextToKobo(limit) ?? NaN, currency: 'NGN' },
          reason,
          expectedVersion: r.version,
        });
        refreshEvents(queryClient);
      }}
      onStale={() => refreshEvents(queryClient)}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="event-reserve-amount">New reserve (₦)</Label>
        <Input
          id="event-reserve-amount"
          inputMode="numeric"
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          data-testid="event-reserve-amount"
        />
      </div>
    </ReasonDialog>
  );
}

type Trust = 'grant' | 'remove' | 'automatic';
const TRUST: Record<
  Trust,
  { mode: AdminEventOrganiser['mode']; label: string; description: string }
> = {
  grant: {
    mode: 'granted',
    label: 'Trust them',
    description: 'They can ask for part of their ticket money before the event.',
  },
  remove: {
    mode: 'removed',
    label: 'Remove trust',
    description: 'They’re paid only after the event. Early payouts already made don’t change.',
  },
  automatic: {
    mode: 'automatic',
    label: 'Use the criteria',
    description: 'The checks below decide whether they’re trusted.',
  },
};

/** The checks behind trust, and the decision (finance, super-admin). */
export function OrganiserDialog({
  organiser: o,
  canDecide,
  onClose,
}: {
  organiser: AdminEventOrganiser;
  canDecide: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Trust | null>(null);
  if (action) {
    return (
      <ReasonDialog
        open
        onOpenChange={(open) => !open && onClose()}
        title={`${TRUST[action].label}: ${o.name}`}
        description={TRUST[action].description}
        confirmLabel={TRUST[action].label}
        destructive={action === 'remove'}
        testId="organiser-trust"
        onConfirm={async (reason) => {
          await adminApi.setOrganiserTrust(o.userId, action, {
            reason,
            expectedVersion: o.version,
          });
          refreshEvents(queryClient);
        }}
        onStale={() => refreshEvents(queryClient)}
      />
    );
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={o.name}
        description={`${o.eventsLabel}. ${o.modeLabel}.`}
        testId="organiser-dialog">
        <ul className="divide-y divide-border text-sm" data-testid="organiser-checks">
          {o.checks.map((c) => (
            <li key={c.label} className="flex items-center justify-between gap-4 py-2">
              <span className="text-text">{c.label}</span>
              <Badge variant={c.met ? 'success' : 'neutral'}>
                {c.met ? (
                  <Check aria-hidden className="h-3 w-3" />
                ) : (
                  <X aria-hidden className="h-3 w-3" />
                )}
                {c.met ? 'Yes' : 'Not yet'}
              </Badge>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {canDecide
            ? (Object.keys(TRUST) as Trust[])
                .filter((a) => TRUST[a].mode !== o.mode)
                .map((a) => (
                  <Button
                    key={a}
                    variant={a === 'grant' ? 'primary' : 'secondary'}
                    onClick={() => setAction(a)}
                    data-testid={`organiser-${a}`}>
                    {TRUST[a].label}
                  </Button>
                ))
            : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** One early payout. A bigger one needs two different people; the server counts them. */
export function EarlyPayoutDialog({
  payout: p,
  onClose,
}: {
  payout: AdminEarlyPayout;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<'approve' | 'refuse' | null>(null);
  if (decision) {
    const approve = decision === 'approve';
    return (
      <ReasonDialog
        open
        onOpenChange={(open) => !open && onClose()}
        title={`${approve ? 'Approve' : 'Refuse'} ${money(p.amount)} for ${p.organiser}`}
        description={
          approve
            ? 'Once enough people have approved it, it goes to their balance. The server checks again that it can still be paid.'
            : 'Nothing is paid now. They get the money after the event, and can ask again.'
        }
        confirmLabel={approve ? 'Approve' : 'Refuse'}
        destructive={!approve}
        note={
          approve
            ? undefined
            : {
                label: 'What the organiser reads',
                placeholder: 'Why not now?',
                min: 10,
                max: 500,
              }
        }
        testId="early-decision"
        onConfirm={async (reason, note) => {
          await adminApi.decideEarlyPayout(p.id, decision, {
            reason,
            expectedVersion: p.version,
            ...(note ? { ownerNote: note } : {}),
          });
          refreshEvents(queryClient);
        }}
        onStale={() => refreshEvents(queryClient)}
      />
    );
  }
  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right text-text">{value}</dd>
    </div>
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={`${money(p.amount)} early`}
        description={`${p.organiser}, for ${p.eventTitle}.`}
        testId="early-dialog">
        <dl className="divide-y divide-border text-sm">
          {row('State', p.stateLabel)}
          {row('Their share of ticket sales', money(p.net))}
          {row('Asked', formatDateTime(p.requestedAt))}
          {row('Approved by', p.approvals.map((a) => a.name).join(', ') || 'Nobody yet')}
        </dl>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <Link
            to={`/events/${encodeURIComponent(p.eventId)}`}
            className="mr-auto text-sm text-accent">
            Open the event
          </Link>
          {p.canRefuse ? (
            <Button
              variant="secondary"
              onClick={() => setDecision('refuse')}
              data-testid="early-refuse">
              Refuse
            </Button>
          ) : null}
          {p.canApprove ? (
            <Button onClick={() => setDecision('approve')} data-testid="early-approve">
              Approve
            </Button>
          ) : null}
          {p.canRefuse || p.canApprove ? null : (
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
        {p.canRefuse && !p.canApprove ? (
          <p className="mt-3 text-sm text-text-muted" data-testid="early-second-person">
            You approved this, so someone else has to approve it too.
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
