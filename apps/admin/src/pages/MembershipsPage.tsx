import type {
  AdminMembership,
  AdminSubscriptionDetail,
  InvoiceStatus,
  SubscriptionStatus,
} from '@nexa/api-contract';
import { formatKobo } from '@nexa/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { ReasonDialog } from '@/components/ReasonDialog';
import { ErrorState, LoadingRows } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { adminApi } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { hasPermission } from '@/lib/sections';
import { useMe } from '@/lib/use-me';

/**
 * R3 memberships in the panel (support, finance, super-admin): a user's memberships as fan and
 * as creator, one membership's invoices and history, and cancel (at period end or now) with a
 * reason. Names only, never phone or email. Every state, amount and date is the server's.
 */

const STATUS: Record<
  SubscriptionStatus,
  { label: string; variant: 'neutral' | 'success' | 'warning' | 'error' }
> = {
  pending: { label: 'Waiting for payment', variant: 'warning' },
  active: { label: 'Active', variant: 'success' },
  renewing: { label: 'Renewing', variant: 'neutral' },
  past_due: { label: 'Past due (grace)', variant: 'warning' },
  lapsed: { label: 'Lapsed', variant: 'error' },
  cancelled_active: { label: 'Cancelled (access to period end)', variant: 'neutral' },
  ended: { label: 'Ended', variant: 'neutral' },
};

const INVOICE: Record<
  InvoiceStatus,
  { label: string; variant: 'neutral' | 'success' | 'warning' | 'error' }
> = {
  pending: { label: 'Pending', variant: 'warning' },
  paid: { label: 'Paid', variant: 'success' },
  failed: { label: 'Failed', variant: 'error' },
  retrying: { label: 'Retrying', variant: 'warning' },
  void: { label: 'Void', variant: 'neutral' },
};

export function SubscriptionStatusBadge({
  status,
  testId,
}: {
  status: SubscriptionStatus;
  testId?: string;
}) {
  return (
    <Badge variant={STATUS[status].variant} data-testid={testId}>
      {STATUS[status].label}
    </Badge>
  );
}

function MembershipTable({
  rows,
  who,
  testId,
}: {
  rows: AdminMembership[];
  who: 'creator' | 'fan';
  testId: string;
}) {
  if (!rows.length) {
    return (
      <p className="text-sm text-text-muted" data-testid={`${testId}-empty`}>
        None.
      </p>
    );
  }
  return (
    <table className="w-full text-sm" data-testid={testId}>
      <thead>
        <tr className="text-left text-text-muted">
          <th className="py-1 pr-4 font-normal">{who === 'creator' ? 'Creator' : 'Member'}</th>
          <th className="py-1 pr-4 font-normal">Tier</th>
          <th className="py-1 pr-4 font-normal">Price</th>
          <th className="py-1 pr-4 font-normal">Status</th>
          <th className="py-1 pr-4 font-normal">Next renewal</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map((m) => (
          <tr key={m.subscriptionId}>
            <td className="py-2 pr-4">
              <Link
                to={`/subscriptions/${encodeURIComponent(m.subscriptionId)}`}
                className="text-accent"
                data-testid={`${testId}-${m.subscriptionId}`}>
                {who === 'creator' ? m.creator.name : m.fan.name}
              </Link>
            </td>
            <td className="py-2 pr-4 text-text">{m.tierName}</td>
            <td className="py-2 pr-4 tabular-nums text-text">{formatKobo(m.price.amountKobo)}</td>
            <td className="py-2 pr-4">
              <SubscriptionStatusBadge status={m.status} />
            </td>
            <td className="py-2 pr-4 text-text-muted">{formatDate(m.nextRenewalAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** On a user's page, for admins with `memberships.view`. */
export function UserMembershipsCard({ userId }: { userId: string }) {
  const me = useMe();
  const allowed = hasPermission(me.data, 'memberships.view');
  const memberships = useQuery({
    queryKey: queryKeys.userMemberships(userId),
    queryFn: () => adminApi.getUserMemberships(userId),
    enabled: allowed,
  });
  if (!allowed) return null;
  return (
    <Card data-testid="user-memberships">
      <h2 className="mb-3 font-medium text-text">Memberships</h2>
      {memberships.isLoading ? (
        <LoadingRows testId="user-memberships-loading" />
      ) : memberships.error || !memberships.data ? (
        <ErrorState
          error={memberships.error}
          onRetry={() => void memberships.refetch()}
          testId="user-memberships-error"
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-text">As a member</h3>
            <MembershipTable
              rows={memberships.data.asFan}
              who="creator"
              testId="user-memberships-fan"
            />
          </div>
          {memberships.data.asCreator ? (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-text">As a creator</h3>
              <ul className="flex flex-wrap gap-2" data-testid="user-memberships-tiers">
                {memberships.data.asCreator.tiers.map((t) => (
                  <li key={t.id}>
                    <Badge variant={t.state === 'live' ? 'outline' : 'neutral'}>
                      {t.name} · {formatKobo(t.price.amountKobo)} · {t.members} members
                      {t.state === 'archived' ? ' · archived' : ''}
                    </Badge>
                  </li>
                ))}
              </ul>
              <MembershipTable
                rows={memberships.data.asCreator.members}
                who="fan"
                testId="user-memberships-members"
              />
            </div>
          ) : null}
        </div>
      )}
    </Card>
  );
}

type When = 'period_end' | 'now';
const CANCEL: Record<When, { label: string; title: string; body: string; destructive: boolean }> = {
  period_end: {
    label: 'Cancel at period end',
    title: 'Cancel this membership',
    body: 'Nothing more is charged. The member keeps access until the end of the paid period. Refunds go through disputes.',
    destructive: false,
  },
  now: {
    label: 'End now',
    title: 'End this membership now',
    body: 'Access ends at once and any open renewal is voided. No refund is made here: refunds go through disputes.',
    destructive: true,
  },
};

/** /subscriptions/:id */
export function SubscriptionDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: queryKeys.subscription(id),
    queryFn: () => adminApi.getSubscription(id),
  });
  const [when, setWhen] = useState<When | null>(null);
  const cancel = useMutation({
    mutationFn: (v: { when: When; reason: string; version: number }) =>
      adminApi.cancelSubscription(id, {
        when: v.when,
        reason: v.reason,
        expectedVersion: v.version,
      }),
    onSuccess: (d) => {
      queryClient.setQueryData(queryKeys.subscription(id), d);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'memberships'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });

  if (detail.isLoading) return <LoadingRows testId="subscription-loading" />;
  if (detail.error || !detail.data) {
    return (
      <ErrorState
        error={detail.error}
        onRetry={() => void detail.refetch()}
        testId="subscription-error"
      />
    );
  }
  const s: AdminSubscriptionDetail = detail.data;

  return (
    <div className="flex flex-col gap-6" data-testid="subscription-detail">
      <Link
        to={`/users/${encodeURIComponent(s.fan.id)}`}
        className="flex items-center gap-1 text-sm text-text-muted">
        <ArrowLeft aria-hidden className="h-4 w-4" /> {s.fan.name}
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-text">
              {s.fan.name} → {s.creator.name}
            </h1>
            <SubscriptionStatusBadge status={s.status} testId="subscription-status" />
          </div>
          <p className="text-sm text-text-muted">
            {s.subscriptionId} · {s.tierName} · {formatKobo(s.price.amountKobo)} a month
          </p>
        </div>
        {s.can.cancel ? (
          <div className="flex gap-2">
            {(Object.keys(CANCEL) as When[]).map((w) => (
              <Button
                key={w}
                variant={CANCEL[w].destructive ? 'destructive' : 'secondary'}
                onClick={() => setWhen(w)}
                data-testid={`subscription-cancel-${w}`}>
                {CANCEL[w].label}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <h2 className="mb-2 font-medium text-text">Membership</h2>
          <dl className="divide-y divide-border text-sm">
            {[
              ['Member since', formatDate(s.since)],
              ['Next renewal', formatDate(s.nextRenewalAt)],
              ['Grace ends', formatDateTime(s.graceEndsAt)],
              ['Access ends', formatDateTime(s.accessEndsAt)],
              ['Pays by', s.methodType ? s.methodType.replace('_', ' ') : '—'],
              ['Creator page', `/${s.creator.storeSlug}`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-2">
                <dt className="text-text-muted">{k}</dt>
                <dd className="text-text">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-medium text-text">History</h2>
            <Link
              to={`/audit-log?targetType=subscription&targetId=${encodeURIComponent(s.subscriptionId)}`}
              className="text-sm text-accent"
              data-testid="subscription-audit-link">
              See the audit log
            </Link>
          </div>
          <ol className="flex flex-col gap-2 text-sm" data-testid="subscription-history">
            {s.history.map((h, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="text-text">{h.what}</span>
                <span className="shrink-0 text-text-muted">
                  {formatDateTime(h.at)} · {h.actor}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <Card>
        <h2 className="mb-2 font-medium text-text">Invoices</h2>
        <table className="w-full text-sm" data-testid="subscription-invoices">
          <thead>
            <tr className="text-left text-text-muted">
              <th className="py-1 pr-4 font-normal">Kind</th>
              <th className="py-1 pr-4 font-normal">Period</th>
              <th className="py-1 pr-4 font-normal">Amount</th>
              <th className="py-1 pr-4 font-normal">Status</th>
              <th className="py-1 pr-4 font-normal">Attempts</th>
              <th className="py-1 pr-4 font-normal">Failure</th>
              <th className="py-1 pr-4 font-normal">Order</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {s.invoices.map((inv) => (
              <tr key={inv.id} data-testid={`subscription-invoice-${inv.id}`}>
                <td className="py-2 pr-4 text-text">{inv.kind}</td>
                <td className="py-2 pr-4 text-text-muted">
                  {formatDate(inv.periodStart)} – {formatDate(inv.periodEnd)}
                </td>
                <td className="py-2 pr-4 tabular-nums text-text">
                  {formatKobo(inv.amount.amountKobo)}
                </td>
                <td className="py-2 pr-4">
                  <Badge variant={INVOICE[inv.status].variant}>{INVOICE[inv.status].label}</Badge>
                </td>
                <td className="py-2 pr-4 tabular-nums text-text">{inv.attempts}</td>
                <td className="py-2 pr-4 text-text-muted">
                  {inv.failure ? inv.failure.message : '—'}
                  {inv.nextRetryAt ? ` (retry ${formatDate(inv.nextRetryAt)})` : ''}
                </td>
                <td className="py-2 pr-4 text-text-muted">{inv.orderId ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {when ? (
        <ReasonDialog
          open
          onOpenChange={(o) => !o && setWhen(null)}
          title={CANCEL[when].title}
          description={CANCEL[when].body}
          confirmLabel={CANCEL[when].label}
          destructive={CANCEL[when].destructive}
          typedConfirmation={when === 'now' ? s.fan.name : undefined}
          testId={`subscription-cancel-${when}-dialog`}
          onConfirm={(reason) => cancel.mutateAsync({ when, reason, version: s.version })}
          onStale={() => void detail.refetch()}>
          <p className="text-sm text-text-muted">The member sees our notice, never your reason.</p>
        </ReasonDialog>
      ) : null}
    </div>
  );
}
